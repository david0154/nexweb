import { Worker, Queue } from 'bullmq';
import IORedis from 'ioredis';
import * as cheerio from 'cheerio';
import robotsParser from 'robots-parser';
import { PrismaClient } from '@prisma/client';
import {
  os, NAMES, INDEX, UA, redisConn, sha, normalize, safeFetch, ensureIndexes,
  simhashBands, hamming, tldOf, isSameHost, normalizeQuery, NEAR_DUPLICATE_MAX_HAMMING, parseRecrawlDays,
} from '../../packages/shared/index.js';
import { extractPage } from './extract.js';
import { renderIfNeeded } from './render.js';
import { isCrawlerTrap, isBlockedPath } from './traps.js';
import { ingestCommonCrawl, patternsFromDomains } from '../common-crawl/index.js';
import { ingestDiscovery, DISCOVERY_TERMS } from '../discovery/index.js';

const db = new PrismaClient();
const redis = new IORedis(redisConn);
const crawlQueue = new Queue('crawl', { connection: redisConn });
const seedsQueue = new Queue('seeds', { connection: redisConn });

const MAX_DEPTH = +(process.env.MAX_DEPTH || 2);
const MAX_PER_DOMAIN = +(process.env.MAX_PAGES_PER_DOMAIN || 200);
const DEFAULT_DELAY_MS = +(process.env.CRAWL_DEFAULT_DELAY_MS || 2000);
const DEFAULT_RECRAWL_DAYS = parseRecrawlDays(process.env.RECRAWL_DAYS, 7);
const MAX_LINKS_PER_PAGE = 100;
const MAX_OUTLINK_EDGES = 200;
const DEFAULT_SEEDS = [
  // Social networks
  'https://www.facebook.com/', 'https://facebook.com/',
  'https://www.instagram.com/', 'https://instagram.com/',
  'https://www.twitter.com/', 'https://twitter.com/',
  'https://www.x.com/', 'https://x.com/',
  'https://www.reddit.com/', 'https://reddit.com/',
  'https://www.linkedin.com/', 'https://linkedin.com/',
  'https://www.tiktok.com/', 'https://tiktok.com/',
  'https://www.pinterest.com/', 'https://pinterest.com/',
  'https://www.tumblr.com/', 'https://tumblr.com/',
  'https://www.snapchat.com/', 'https://snapchat.com/',
  'https://www.discord.com/', 'https://discord.com/',
  'https://www.twitch.tv/', 'https://twitch.tv/',
  // Search and reference
  'https://www.youtube.com/', 'https://youtube.com/',
  'https://www.wikipedia.org/', 'https://wikipedia.org/',
  'https://www.github.com/', 'https://github.com/',
  'https://stackoverflow.com/',
  'https://www.quora.com/', 'https://quora.com/',
  'https://medium.com/',
  // News and media
  'https://www.cnn.com/', 'https://cnn.com/',
  'https://www.bbc.com/', 'https://bbc.com/',
  'https://www.nytimes.com/', 'https://nytimes.com/',
  'https://www.theguardian.com/', 'https://guardian.com/',
  'https://www.reuters.com/', 'https://reuters.com/',
  'https://www.bloomberg.com/', 'https://bloomberg.com/',
  // Tech and shopping
  'https://www.amazon.com/', 'https://amazon.com/',
  'https://www.ebay.com/', 'https://ebay.com/',
  'https://www.apple.com/', 'https://apple.com/',
  'https://www.microsoft.com/', 'https://microsoft.com/',
  'https://www.google.com/', 'https://google.com/',
  'https://www.netflix.com/', 'https://netflix.com/',
  'https://www.spotify.com/', 'https://spotify.com/',
  // NexWeb and related
  'https://nexuzy.in/', 'https://www.nexuzy.in/',
  'https://devilone.in/', 'https://www.devilone.in/',
  'https://hypechats.com/', 'https://www.hypechats.com/',
  'https://hotelrajsonia.in/', 'https://www.hotelrajsonia.in/',
];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const robotsCache = new Map();
const policyCache = new Map();
let runtimeCache = { value: null, until: 0 };

// Re-read admin settings (SystemSetting.recrawl_days) at most every 30 seconds
// so changes from the admin dashboard apply without restarting the crawler.
async function getRuntimeSettings() {
  if (runtimeCache.value && runtimeCache.until > Date.now()) return runtimeCache.value;
  let recrawlDays = DEFAULT_RECRAWL_DAYS;
  try {
    const row = await db.systemSetting.findUnique({ where: { key: 'recrawl_days' } });
    if (row) recrawlDays = parseRecrawlDays(row.value, DEFAULT_RECRAWL_DAYS);
  } catch {}
  runtimeCache = { value: { recrawlDays, recrawlMs: recrawlDays * 86_400_000 }, until: Date.now() + 30_000 };
  return runtimeCache.value;
}

// One request at a time per host, spaced by the configured delay.
async function polite(host, ms) {
  while (!(await redis.set('host:' + host, 1, 'PX', ms, 'NX'))) await sleep(250);
}

async function getDomainSettings(domain) {
  const now = Date.now();
  const hit = policyCache.get(domain);
  if (hit && hit.until > now) return hit.value;
  const [blocked, policy] = await Promise.all([
    db.blockedDomain.findUnique({ where: { domain } }),
    db.domainPolicy.findUnique({ where: { domain } }),
  ]);
  const value = {
    blocked: !!blocked || (policy ? !policy.allowCrawl : false),
    maxPages: policy?.maxPagesPerDomain ?? MAX_PER_DOMAIN,
    maxDepth: policy?.maxDepth ?? MAX_DEPTH,
    crawlDelayMs: policy?.crawlDelayMs ?? null,
  };
  policyCache.set(domain, { value, until: now + 60_000 });
  return value;
}

async function robots(url) {
  const origin = new URL(url).origin;
  const hit = robotsCache.get(origin);
  if (hit && hit.until > Date.now()) return hit.entry;
  const file = origin + '/robots.txt';
  await polite(new URL(url).host, 1000);
  let res;
  try {
    res = await safeFetch(file, 500_000);
  } catch (e) {
    throw new Error('robots.txt unavailable: ' + e.message);
  }
  if (res.status >= 500 || res.status === 429) throw new Error('robots.txt unavailable: HTTP ' + res.status);
  const rules = robotsParser(file, res.status === 200 ? res.body : '');
  let sitemaps = [];
  try {
    sitemaps = rules.getSitemaps() || [];
  } catch {}
  const entry = { rules, sitemaps };
  robotsCache.set(origin, { entry, until: Date.now() + 3_600_000 });
  // Discover sitemap URLs declared in robots.txt once per origin per day.
  if (sitemaps.length && (await redis.set('robots-sitemaps:' + origin, '1', 'EX', 86_400, 'NX'))) {
    for (const sm of sitemaps.slice(0, 20)) {
      const smUrl = normalize(sm, origin + '/');
      if (smUrl) await seedsQueue.add('seed', { url: smUrl, source: 'sitemap' }, { removeOnComplete: true, removeOnFail: 200 });
    }
  }
  return entry;
}

const mark = (url, status, extra = {}) =>
  db.discoveredUrl.update({ where: { urlHash: sha(url) }, data: { status, crawledAt: new Date(), ...extra } }).catch(() => {});

const history = (url, action, reason) =>
  db.indexingHistory.create({ data: { urlHash: sha(url), url: url.slice(0, 2000), action, reason: String(reason || '').slice(0, 200) } }).catch(() => {});

async function enqueueFetch(url, depth) {
  await crawlQueue.add('fetch', { url, depth }, {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: true,
    removeOnFail: 500,
  });
}

async function discover(raw, base, depth, source = 'link') {
  const url = normalize(raw, base);
  if (!url) return false;
  // Skip crawler traps and blocked paths.
  const trap = isCrawlerTrap(url);
  if (trap.trap) return false;
  try {
    const u = new URL(url);
    if (isBlockedPath(u.pathname)) return false;
  } catch {}
  const domain = new URL(url).hostname;
  const settings = await getDomainSettings(domain);
  if (settings.blocked || depth > settings.maxDepth) return false;
  const urlHash = sha(url);
  const existing = await db.discoveredUrl.findUnique({ where: { urlHash }, select: { urlHash: true } });
  if (existing) return false;
  if ((await db.discoveredUrl.count({ where: { domain } })) >= settings.maxPages) return false;
  const { count } = await db.discoveredUrl.createMany({ data: [{ urlHash, url, domain, depth, crawlSource: source }], skipDuplicates: true });
  if (!count) return false;
  await enqueueFetch(url, depth);
  return true;
}

async function recordFailure(url, domain, urlHash, started, error, httpStatus = null) {
  const msg = String(error?.message || error).slice(0, 500);
  await db.crawlHistory.create({ data: { urlHash, url, domain, status: 'failed', httpStatus, durationMs: Date.now() - started, error: msg } }).catch(() => {});
  await mark(url, 'failed', { lastError: msg, httpStatus });
  await history(url, 'skipped', 'crawl failed: ' + msg);
}

async function osHistory(doc) {
  try {
    await os.index({ index: NAMES.crawlHistory, body: { ...doc, crawledAt: new Date() } });
  } catch {}
}

async function indexEdges(url, domain, links, now) {
  const ops = [];
  for (const l of links.slice(0, MAX_OUTLINK_EDGES)) {
    const target = normalize(l.url);
    if (!target) continue;
    ops.push({ index: { _index: NAMES.links, _id: sha(url + '|' + target) } });
    ops.push({
      sourceUrl: url, sourceDomain: domain, targetUrl: target, targetDomain: new URL(target).hostname,
      anchor: (l.anchor || '').slice(0, 200), nofollow: !!l.nofollow, lastSeen: now,
    });
  }
  if (!ops.length) return;
  try {
    await os.bulk({ body: ops, refresh: false });
  } catch (e) {
    console.error('link graph update failed', e.message);
  }
}

async function updateDomain(domain, { newIndexed = 0, outlinks = 0, quality = 0 } = {}) {
  try {
    await os.update({
      index: NAMES.domains,
      id: domain,
      retry_on_conflict: 3,
      body: {
        script: {
          source: `ctx._source.domain = params.domain;
            ctx._source.indexedCount = (ctx._source.indexedCount ?: 0) + params.indexed;
            ctx._source.pageCount = ctx._source.indexedCount;
            ctx._source.outlinks = (ctx._source.outlinks ?: 0) + params.outlinks;
            if (params.indexed > 0) { ctx._source.sumQuality = (ctx._source.sumQuality ?: 0) + params.quality; }
            else if (ctx._source.sumQuality != null) { ctx._source.sumQuality = Math.max(0, ctx._source.sumQuality + params.quality); }
            var avg = (ctx._source.sumQuality ?: 0) / Math.max(1, ctx._source.indexedCount ?: 1);
            ctx._source.reputation = Math.round((Math.min(1.0, Math.log(1 + (ctx._source.incomingLinks ?: 0)) / 8) * 0.5 + Math.min(1.0, avg) * 0.5) * 1000) / 1000;
            ctx._source.updatedAt = params.now;`,
          params: { domain, indexed: newIndexed, outlinks, quality: newIndexed > 0 ? quality : 0, now: new Date().toISOString() },
        },
        upsert: {
          domain, siteUrl: 'https://' + domain, pageCount: 0, indexedCount: 0, incomingLinks: 0, outlinks: 0,
          sumQuality: 0, reputation: 0, updatedAt: new Date().toISOString(),
        },
      },
    });
  } catch (e) {
    console.error('domain update failed', domain, e.message);
  }
}

async function addSuggestion(text, type, weight = 1) {
  const t = normalizeQuery(text);
  if (t.length < 3 || t.length > 80) return;
  try {
    await os.update({
      index: NAMES.suggestions,
      id: type + ':' + sha(t),
      retry_on_conflict: 3,
      body: {
        script: {
          source: 'ctx._source.weight = (ctx._source.weight ?: 0) + params.w; ctx._source.updatedAt = params.now;',
          params: { w: weight, now: new Date().toISOString() },
        },
        upsert: { text: t, type, weight, updatedAt: new Date().toISOString(), suggest: { input: [t], weight } },
      },
    });
  } catch {}
}

async function trackJob(job, url, status, error = null) {
  if (!job?.id) return;
  const jobId = String(job.id);
  const domain = new URL(url).hostname;
  const data = {
    status,
    error: error ? String(error).slice(0, 500) : null,
    attempts: (job.attemptsMade || 0) + 1,
    finishedAt: ['done', 'failed'].includes(status) ? new Date() : null,
  };
  try {
    await db.crawlJob.upsert({
      where: { jobId },
      create: { jobId, urlHash: sha(url), url: url.slice(0, 2000), domain, type: job.name === 'recrawl' ? 'recrawl' : 'fetch', ...data },
      update: data,
    });
  } catch {}
}

async function crawl(job) {
  const { url, depth = 0 } = job.data;
  const started = Date.now();
  const domain = new URL(url).hostname;
  const urlHash = sha(url);
  await trackJob(job, url, 'active');

  const settings = await getDomainSettings(domain);
  if (settings.blocked) return mark(url, 'blocked_domain', { lastError: 'Domain is blocked' });

  let entry;
  try {
    entry = await robots(url);
  } catch (e) {
    await recordFailure(url, domain, urlHash, started, e);
    throw e;
  }
  const { rules } = entry;
  if (rules.isAllowed(url, UA) === false) {
    await osHistory({ url, urlHash, domain, status: 'blocked_robots' });
    return mark(url, 'blocked_robots', { httpStatus: null });
  }

  const crawlDelaySeconds = rules.getCrawlDelay(UA);
  const delayMs = settings.crawlDelayMs ?? Math.min((crawlDelaySeconds || DEFAULT_DELAY_MS / 1000) * 1000, 60_000);
  await polite(domain, delayMs);

  let res;
  try {
    res = await safeFetch(url);
  } catch (e) {
    await recordFailure(url, domain, urlHash, started, e);
    throw e;
  }
  const base = { url, urlHash, domain, httpStatus: res.status };
  await db.crawlHistory.create({
    data: { urlHash, url, domain, status: 'fetched', httpStatus: res.status, durationMs: Date.now() - started, bytes: Buffer.byteLength(res.body) },
  }).catch(() => {});
  await osHistory({ ...base, status: 'fetched', durationMs: Date.now() - started, bytes: Buffer.byteLength(res.body) });

  if (res.status === 429 || res.status >= 500) {
    const e = new Error('HTTP ' + res.status);
    await recordFailure(url, domain, urlHash, started, e, res.status);
    throw e;
  }
  if (res.status !== 200) {
    await mark(url, 'http_' + res.status, { httpStatus: res.status, lastError: 'HTTP ' + res.status });
    await history(url, 'skipped', 'HTTP ' + res.status);
    return;
  }

  // Redirect targets go back through discovery so their robots.txt is checked.
  if (res.url !== url) {
    await discover(res.url, url, depth, 'redirect');
    await history(url, 'skipped', 'redirected to ' + res.url);
    return mark(url, 'redirected', { httpStatus: res.status, canonicalUrl: res.url, duplicateOf: res.url });
  }

  // XML sitemaps, sitemap indexes and RSS/Atom feeds.
  const isXml = /xml|rss|atom/.test(res.type) && !/xhtml/.test(res.type);
  if (isXml) {
    const $ = cheerio.load(res.body, { xml: true });
    const isSitemapIndex = $('sitemapindex').length > 0;
    const locs = $('sitemapindex > sitemap > loc, urlset > url > loc').map((_, e) => $(e).text().trim()).get().filter(Boolean);
    let discovered = 0;
    let queuedSitemaps = 0;
    for (const loc of locs.slice(0, 5000)) {
      if (isSitemapIndex) {
        const smUrl = normalize(loc, res.url);
        if (smUrl) {
          await seedsQueue.add('seed', { url: smUrl, source: 'sitemap' }, { removeOnComplete: true, removeOnFail: 200 });
          queuedSitemaps++;
        }
      } else if (await discover(loc, res.url, 0, 'sitemap')) {
        discovered++;
      }
    }
    for (const el of $('item > link, entry > link').toArray()) {
      const loc = $(el).attr('href') || $(el).text().trim();
      if (loc && (await discover(loc, res.url, 0, 'feed'))) discovered++;
    }
    await db.sitemap.updateMany({ where: { url: res.url, status: 'queued' }, data: { status: 'fetched', lastFetchedAt: new Date(), urlCount: isSitemapIndex ? queuedSitemaps : discovered, error: null } }).catch(() => {});
    await history(url, 'sitemap', `discovered=${discovered} queued_sitemaps=${queuedSitemaps}`);
    return mark(url, 'sitemap', { httpStatus: 200 });
  }

  if (!res.type.includes('text/html') && !res.type.includes('application/xhtml')) {
    return mark(url, 'skipped_type', { httpStatus: 200 });
  }

  let page = extractPage(res.body, res.url);
  if (page.wordCount < 50 && process.env.PLAYWRIGHT_ENABLED === 'true') {
    const rendered = await renderIfNeeded(res.url).catch(() => null);
    if (rendered) {
      const renderedPage = extractPage(rendered, res.url);
      if (renderedPage.wordCount > page.wordCount) page = renderedPage;
    }
  }

  if (page.noindex) return mark(url, 'noindex', { httpStatus: 200, title: page.title.slice(0, 500) });

  // Canonical consolidation (same host only).
  if (page.canonical && page.canonical !== url && isSameHost(page.canonical, url)) {
    await discover(page.canonical, url, depth, 'canonical');
    await history(url, 'skipped', 'canonical: ' + page.canonical);
    return mark(url, 'duplicate', { httpStatus: 200, canonicalUrl: page.canonical, duplicateOf: page.canonical, contentHash: page.contentHash });
  }

  const prior = await db.discoveredUrl.findUnique({ where: { urlHash }, select: { status: true, firstDiscoveredAt: true } });
  const bands = simhashBands(page.simhash);

  // Exact duplicate by content hash.
  const exact = await db.discoveredUrl.findFirst({
    where: { contentHash: page.contentHash, status: 'indexed', urlHash: { not: urlHash } },
    select: { url: true },
  });
  if (exact) {
    await history(url, 'skipped', 'exact duplicate of ' + exact.url);
    return mark(url, 'duplicate', { httpStatus: 200, contentHash: page.contentHash, simhash: page.simhash, duplicateOf: exact.url });
  }

  // Near duplicate by SimHash bands + Hamming distance.
  if (page.wordCount >= 30) {
    const candidates = await db.discoveredUrl.findMany({
      where: {
        status: 'indexed', urlHash: { not: urlHash }, contentHash: { not: page.contentHash },
        OR: [{ band0: bands[0] }, { band1: bands[1] }, { band2: bands[2] }, { band3: bands[3] }],
      },
      select: { url: true, simhash: true },
      take: 25,
    });
    const near = candidates.find(c => c.simhash && hamming(c.simhash, page.simhash) <= NEAR_DUPLICATE_MAX_HAMMING);
    if (near) {
      await history(url, 'skipped', 'near duplicate of ' + near.url);
      return mark(url, 'duplicate', {
        httpStatus: 200, contentHash: page.contentHash, simhash: page.simhash,
        band0: bands[0], band1: bands[1], band2: bands[2], band3: bands[3], duplicateOf: near.url,
      });
    }
  }

  // Follow links and record the link graph.
  if (!page.nofollow) {
    for (const l of page.links.slice(0, MAX_LINKS_PER_PAGE)) {
      if (!l.nofollow) await discover(l.url, url, depth + 1, 'link');
    }
  }
  const now = new Date();
  await indexEdges(url, domain, page.links, now).catch(() => {});

  // Index the document in NexWeb's own OpenSearch index.
  await os.index({
    index: INDEX,
    id: urlHash,
    body: {
      url,
      originalUrl: url,
      canonicalUrl: url,
      domain,
      tld: tldOf(domain),
      title: page.title || url,
      description: page.description || page.text.slice(0, 200),
      headings: page.headings.join(' '),
      text: page.text,
      language: page.language,
      category: page.category || ['all'],
      contentHash: page.contentHash,
      simhash: page.simhash,
      httpStatus: res.status,
      depth,
      outlinkCount: page.links.length,
      qualityScore: page.quality,
      spamScore: page.spam,
      adult: page.adult,
      crawlSource: 'crawler',
      firstDiscoveredAt: prior?.firstDiscoveredAt || now,
      crawledAt: now,
      lastModified: page.lastModified || (res.lastModified && !Number.isNaN(Date.parse(res.lastModified)) ? new Date(res.lastModified) : null),
      indexedAt: now,
    },
  });

  const wasIndexed = prior?.status === 'indexed';
  const { recrawlMs } = await getRuntimeSettings();
  await db.discoveredUrl.update({
    where: { urlHash },
    data: {
      status: 'indexed', httpStatus: 200, title: page.title.slice(0, 500), language: page.language,
      contentHash: page.contentHash, simhash: page.simhash,
      band0: bands[0], band1: bands[1], band2: bands[2], band3: bands[3],
      qualityScore: page.quality, spamScore: page.spam, lastError: null,
      crawledAt: now, nextCrawlAt: new Date(now.getTime() + recrawlMs),
    },
  });
  await history(url, wasIndexed ? 'updated' : 'indexed', `quality=${page.quality} spam=${page.spam}`);
  await addSuggestion(page.title, 'title', 1);
  for (const h of page.topHeadings.slice(0, 3)) await addSuggestion(h, 'heading', 1);
  await updateDomain(domain, { newIndexed: wasIndexed ? 0 : 1, outlinks: page.links.length, quality: page.quality });

  // Schedule the next recrawl.
  const after = await getDomainSettings(domain);
  if (!after.blocked) {
    await crawlQueue.add('recrawl', { url, depth: 0 }, {
      delay: recrawlMs,
      jobId: 'recrawl:' + urlHash,
      removeOnComplete: true,
      removeOnFail: true,
    }).catch(() => {});
  }
}

async function processJob(job) {
  if (job.name === 'recrawl') {
    const { url, depth = 0 } = job.data;
    await trackJob(job, url, 'active');
    await enqueueFetch(url, depth);
    const { recrawlMs } = await getRuntimeSettings();
    await db.discoveredUrl.update({
      where: { urlHash: sha(url) },
      data: { nextCrawlAt: new Date(Date.now() + recrawlMs) },
    }).catch(() => {});
    return { requeued: true };
  }
  return crawl(job);
}

await ensureIndexes();

const configuredSeeds = (process.env.DEFAULT_SEED_URLS || '').split(',').map(s => s.trim()).filter(Boolean);
const initialSeeds = configuredSeeds.length ? configuredSeeds : DEFAULT_SEEDS;
if (await redis.set('nexweb:default-seeds:v2', '1', 'NX', 'EX', 3600)) {
  for (const url of initialSeeds) {
    const normalized = normalize(url);
    if (normalized) await seedsQueue.add('seed', { url: normalized, source: 'default' }, { removeOnComplete: true, removeOnFail: 200 });
  }
}

// Seed extra URLs from DuckDuckGo discovery (best-effort, never blocks startup).
if (process.env.DUCKDUCKGO_DISCOVERY_ENABLED !== 'false' && await redis.set('nexweb:ddg-discovery-seeds:v1', '1', 'NX', 'EX', 3600)) {
  (async () => {
    try {
      const result = await ingestDiscovery({
        terms: DISCOVERY_TERMS,
        maxTerms: +(process.env.DUCKDUCKGO_DISCOVERY_TERMS || 30),
        normalizeFn: normalize,
        enqueueFn: async (url, source) => { await seedsQueue.add('seed', { url, source }, { removeOnComplete: true, removeOnFail: 200 }); },
      });
      console.log('DuckDuckGo discovery seeded', result.enqueued, 'urls');
    } catch (e) {
      console.error('DuckDuckGo discovery seeding failed', e.message);
    }
  })();
}

// Seed extra URLs from Common Crawl (best-effort, never blocks startup).
if (process.env.COMMON_CRAWL_ENABLED !== 'false' && await redis.set('nexweb:commoncrawl-seeds:v2', '1', 'NX', 'EX', 3600)) {
  (async () => {
    try {
      const domains = initialSeeds.map(u => { try { return new URL(u).hostname; } catch { return null; } }).filter(Boolean);
      const result = await ingestCommonCrawl({
        domains,
        limitPerPattern: +(process.env.COMMON_CRAWL_LIMIT || 50),
        normalizeFn: normalize,
        enqueueFn: async (url, source) => { await seedsQueue.add('seed', { url, source }, { removeOnComplete: true, removeOnFail: 200 }); },
      });
      console.log('Common Crawl seeded', result.enqueued, 'urls');
    } catch (e) {
      console.error('Common Crawl seeding failed', e.message);
    }
  })();
}

new Worker('seeds', async job => {
  const { url, source = 'seed' } = job.data || {};
  if (!url) return;
  await discover(url, undefined, 0, source);
}, { connection: redisConn, concurrency: 4 }).on('failed', (j, e) => console.error('seed failed', j?.data?.url, e.message));

new Worker('crawl', async job => {
  try {
    const result = await processJob(job);
    await trackJob(job, job.data.url, 'done');
    return result;
  } catch (e) {
    await trackJob(job, job.data.url, 'failed', e.message);
    throw e;
  }
}, { connection: redisConn, concurrency: +(process.env.CRAWLER_CONCURRENCY || 4) })
  .on('failed', (j, e) => console.error('crawl failed', j?.data?.url, e.message));

console.log('NexWeb crawler started');
