import { randomBytes } from 'node:crypto';
import dns from 'node:dns/promises';
import * as cheerio from 'cheerio';
import { requireUser } from '../auth.js';
import { auditReq } from '../audit.js';
import { enqueueSeed } from '../queues.js';
import { toDomain, normalize, safeFetch, os, NAMES, INDEX, sha } from '../../../packages/shared/index.js';

const ID_PARAM = { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[0-9]{1,10}$' } } };
const DAILY_URL_LIMIT = 200;

const sameSite = (domain, host) => host === domain || host.endsWith('.' + domain);

async function checkDns(domain, token) {
  for (const name of [domain, '_nexweb-verify.' + domain]) {
    try {
      const records = await dns.resolveTxt(name);
      const flat = records.map(r => r.join(''));
      if (flat.some(t => t.includes('nexweb-verify=' + token))) return { ok: true, detail: `TXT record found on ${name}` };
    } catch {}
  }
  return { ok: false, detail: `Add a TXT record to ${domain}: nexweb-verify=${token}` };
}

async function checkFile(domain, token) {
  for (const path of [`/nexweb-verify-${token}.txt`, `/.well-known/nexweb-verify-${token}.txt`]) {
    try {
      const res = await safeFetch('https://' + domain + path, 10_000);
      if (res.status === 200 && res.body.trim() === token) return { ok: true, detail: `File ${path} found` };
    } catch {}
  }
  return { ok: false, detail: `Create https://${domain}/nexweb-verify-${token}.txt with the token ${token} as its content` };
}

async function checkMeta(domain, token) {
  try {
    const res = await safeFetch('https://' + domain + '/', 500_000);
    if (res.status !== 200) return { ok: false, detail: 'Homepage returned HTTP ' + res.status };
    const $ = cheerio.load(res.body);
    const content = $('meta[name="nexweb-site-verification"]').attr('content');
    if (content === token) return { ok: true, detail: 'Meta tag found' };
    return { ok: false, detail: `Add <meta name="nexweb-site-verification" content="${token}"> to https://${domain}/` };
  } catch (e) {
    return { ok: false, detail: 'Homepage fetch failed: ' + e.message };
  }
}

async function siteStats(db, domain) {
  const grouped = await db.discoveredUrl.groupBy({
    by: ['status'], where: { domain }, _count: { _all: true }, _max: { crawledAt: true },
  });
  const byStatus = Object.fromEntries(grouped.map(g => [g.status, g._count._all]));
  const lastCrawl = grouped.reduce((m, g) => (g._max.crawledAt && (!m || g._max.crawledAt > m) ? g._max.crawledAt : m), null);
  return {
    discovered: Object.values(byStatus).reduce((a, b) => a + b, 0),
    indexed: byStatus.indexed || 0,
    duplicates: byStatus.duplicate || 0,
    blocked: (byStatus.blocked_robots || 0) + (byStatus.blocked_domain || 0),
    byStatus,
    lastCrawl,
  };
}

const serializeSite = s => ({
  id: s.id, domain: s.domain, siteUrl: s.siteUrl, status: s.status, verified: !!s.verifiedAt,
  verifiedAt: s.verifiedAt, verificationToken: s.verificationToken, createdAt: s.createdAt,
});

export default async function webmasterRoutes(app) {
  const db = app.db;
  const guard = { preHandler: requireUser };

  async function ownedSite(req, id) {
    const site = await db.website.findUnique({ where: { id: Number(id) } });
    if (!site || site.userId !== req.session.user.id) return null;
    return site;
  }
  const notFound = reply => reply.code(404).send({ error: 'Website not found', code: 'SITE_NOT_FOUND' });

  // ----- Website registration -----
  app.post('/api/v1/webmaster/sites', {
    ...guard,
    schema: {
      body: {
        type: 'object', required: ['site'], additionalProperties: false,
        properties: { site: { type: 'string', minLength: 3, maxLength: 2048 } },
      },
    },
  }, async (req, reply) => {
    const domain = toDomain(req.body.site);
    if (!domain) return reply.code(400).send({ error: 'Enter a valid domain or URL', code: 'INVALID_DOMAIN' });
    const blocked = await db.blockedDomain.findUnique({ where: { domain } });
    if (blocked) return reply.code(403).send({ error: 'This domain is blocked from NexWeb', code: 'DOMAIN_BLOCKED' });
    const existing = await db.website.findUnique({ where: { domain } });
    if (existing) return reply.code(409).send({ error: existing.userId === req.session.user.id ? 'You already registered this domain' : 'This domain is already registered', code: 'DOMAIN_TAKEN' });
    const site = await db.website.create({
      data: { userId: req.session.user.id, domain, siteUrl: 'https://' + domain, verificationToken: randomBytes(16).toString('hex') },
    });
    await auditReq(db, req, 'webmaster.site.create', domain);
    return reply.code(201).send({ site: serializeSite(site) });
  });

  app.get('/api/v1/webmaster/sites', guard, async req => {
    const sites = await db.website.findMany({ where: { userId: req.session.user.id }, orderBy: { createdAt: 'asc' } });
    return { sites: await Promise.all(sites.map(async s => ({ ...serializeSite(s), stats: await siteStats(db, s.domain) }))) };
  });

  app.get('/api/v1/webmaster/sites/:id', { ...guard, schema: { params: ID_PARAM } }, async (req, reply) => {
    const site = await ownedSite(req, req.params.id);
    if (!site) return notFound(reply);
    const [stats, sitemaps, removalRequests, verifications, policy] = await Promise.all([
      siteStats(db, site.domain),
      db.sitemap.findMany({ where: { websiteId: site.id }, orderBy: { lastSubmittedAt: 'desc' }, take: 50 }),
      db.removalRequest.findMany({ where: { websiteId: site.id }, orderBy: { createdAt: 'desc' }, take: 50 }),
      db.websiteVerification.findMany({ where: { websiteId: site.id }, orderBy: { checkedAt: 'desc' }, take: 20 }),
      db.domainPolicy.findUnique({ where: { domain: site.domain } }),
    ]);
    return {
      site: serializeSite(site), stats, sitemaps, removalRequests, verifications,
      robots: { allowCrawl: policy ? policy.allowCrawl : true, crawlDelayMs: policy?.crawlDelayMs ?? null },
    };
  });

  // ----- Domain ownership verification -----
  app.post('/api/v1/webmaster/sites/:id/verify', {
    ...guard,
    schema: {
      params: ID_PARAM,
      body: { type: 'object', required: ['method'], additionalProperties: false, properties: { method: { type: 'string', enum: ['dns', 'file', 'meta'] } } },
    },
  }, async (req, reply) => {
    const site = await ownedSite(req, req.params.id);
    if (!site) return notFound(reply);
    const { method } = req.body;
    const result = method === 'dns'
      ? await checkDns(site.domain, site.verificationToken)
      : method === 'file'
        ? await checkFile(site.domain, site.verificationToken)
        : await checkMeta(site.domain, site.verificationToken);
    await db.websiteVerification.create({
      data: { websiteId: site.id, method, status: result.ok ? 'passed' : 'failed', detail: result.detail.slice(0, 500) },
    });
    if (result.ok) {
      const now = new Date();
      await db.website.update({ where: { id: site.id }, data: { verifiedAt: site.verifiedAt || now, status: 'verified' } });
      await db.domainPolicy.upsert({
        where: { domain: site.domain },
        create: { domain: site.domain, allowCrawl: true },
        update: { allowCrawl: true },
      });
      // Starter crawl: homepage plus robots.txt sitemaps (processed by the crawler's robots rules).
      await enqueueSeed(site.siteUrl + '/', 'webmaster');
    }
    await auditReq(db, req, 'webmaster.site.verify', site.domain, { method, ok: result.ok });
    return { verified: !!site.verifiedAt || result.ok, method, ok: result.ok, detail: result.detail };
  });

  // ----- Sitemaps -----
  app.post('/api/v1/webmaster/sitemaps', {
    ...guard,
    schema: {
      body: {
        type: 'object', required: ['websiteId', 'url'], additionalProperties: false,
        properties: { websiteId: { type: 'integer', minimum: 1 }, url: { type: 'string', minLength: 3, maxLength: 2000 } },
      },
    },
  }, async (req, reply) => {
    const site = await ownedSite(req, req.body.websiteId);
    if (!site) return notFound(reply);
    if (!site.verifiedAt) return reply.code(403).send({ error: 'Verify domain ownership first', code: 'NOT_VERIFIED' });
    const url = normalize(req.body.url);
    if (!url) return reply.code(400).send({ error: 'Enter a valid sitemap URL', code: 'INVALID_URL' });
    if (!sameSite(site.domain, new URL(url).hostname)) return reply.code(400).send({ error: 'The sitemap must be on your verified domain', code: 'WRONG_DOMAIN' });
    const existing = await db.sitemap.findFirst({ where: { websiteId: site.id, url } });
    const sitemap = existing
      ? await db.sitemap.update({ where: { id: existing.id }, data: { status: 'queued', lastSubmittedAt: new Date(), error: null } })
      : await db.sitemap.create({ data: { websiteId: site.id, url } });
    await enqueueSeed(url, 'sitemap');
    await auditReq(db, req, 'webmaster.sitemap.submit', url);
    return reply.code(201).send({ sitemap });
  });

  app.get('/api/v1/webmaster/sitemaps', guard, async (req, reply) => {
    const sites = await db.website.findMany({ where: { userId: req.session.user.id }, select: { id: true } });
    const ids = sites.map(s => s.id);
    if (req.query.websiteId) {
      if (!ids.includes(Number(req.query.websiteId))) return notFound(reply);
      return { sitemaps: await db.sitemap.findMany({ where: { websiteId: Number(req.query.websiteId) }, orderBy: { lastSubmittedAt: 'desc' } }) };
    }
    return { sitemaps: await db.sitemap.findMany({ where: { websiteId: { in: ids } }, orderBy: { lastSubmittedAt: 'desc' }, take: 100 }) };
  });

  // ----- URL submission -----
  app.post('/api/v1/webmaster/urls', {
    ...guard,
    schema: {
      body: {
        type: 'object', required: ['websiteId', 'urls'], additionalProperties: false,
        properties: {
          websiteId: { type: 'integer', minimum: 1 },
          urls: { type: 'array', minItems: 1, maxItems: 100, items: { type: 'string', maxLength: 2000 } },
        },
      },
    },
  }, async (req, reply) => {
    const site = await ownedSite(req, req.body.websiteId);
    if (!site) return notFound(reply);
    if (!site.verifiedAt) return reply.code(403).send({ error: 'Verify domain ownership first', code: 'NOT_VERIFIED' });
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const submittedToday = await db.discoveredUrl.count({
      where: { domain: site.domain, crawlSource: 'webmaster', firstDiscoveredAt: { gte: startOfDay } },
    });
    let remaining = Math.max(0, DAILY_URL_LIMIT - submittedToday);
    const queued = [];
    const rejected = [];
    for (const raw of req.body.urls) {
      if (remaining <= 0) { rejected.push({ url: raw, reason: 'Daily submission limit reached' }); continue; }
      const url = normalize(raw);
      if (!url) { rejected.push({ url: raw, reason: 'Invalid URL' }); continue; }
      if (!sameSite(site.domain, new URL(url).hostname)) { rejected.push({ url, reason: 'URL is not on your verified domain' }); continue; }
      await enqueueSeed(url, 'webmaster');
      queued.push(url);
      remaining--;
    }
    await auditReq(db, req, 'webmaster.urls.submit', site.domain, { queued: queued.length, rejected: rejected.length });
    return { queued: queued.length, rejected };
  });

  // ----- Index status and crawl errors -----
  app.get('/api/v1/webmaster/index-status', { ...guard, schema: { querystring: { type: 'object', properties: { websiteId: { type: 'integer', minimum: 1 } }, required: ['websiteId'] } } }, async (req, reply) => {
    const site = await ownedSite(req, req.query.websiteId);
    if (!site) return notFound(reply);
    const [stats, policy, sitemaps] = await Promise.all([
      siteStats(db, site.domain),
      db.domainPolicy.findUnique({ where: { domain: site.domain } }),
      db.sitemap.findMany({ where: { websiteId: site.id }, orderBy: { lastSubmittedAt: 'desc' }, take: 10 }),
    ]);
    return {
      domain: site.domain, verified: !!site.verifiedAt, stats, sitemaps,
      robots: { allowCrawl: policy ? policy.allowCrawl : true, crawlDelayMs: policy?.crawlDelayMs ?? null },
      lastCrawl: stats.lastCrawl,
    };
  });

  app.get('/api/v1/webmaster/crawl-errors', { ...guard, schema: { querystring: { type: 'object', properties: { websiteId: { type: 'integer', minimum: 1 } }, required: ['websiteId'] } } }, async (req, reply) => {
    const site = await ownedSite(req, req.query.websiteId);
    if (!site) return notFound(reply);
    const pages = await db.discoveredUrl.findMany({
      where: {
        domain: site.domain,
        OR: [
          { status: 'failed' }, { status: 'blocked_robots' }, { status: 'blocked_domain' },
          { status: 'skipped_type' }, { status: 'noindex' }, { status: { startsWith: 'http_' } },
        ],
      },
      select: { url: true, status: true, httpStatus: true, lastError: true, crawledAt: true },
      orderBy: { crawledAt: 'desc' },
      take: 100,
    });
    return { errors: pages };
  });

  // ----- Removal requests -----
  app.post('/api/v1/webmaster/removal-requests', {
    ...guard,
    schema: {
      body: {
        type: 'object', required: ['websiteId', 'reason'], additionalProperties: false,
        properties: {
          websiteId: { type: 'integer', minimum: 1 },
          url: { type: 'string', maxLength: 2000 },
          reason: { type: 'string', minLength: 5, maxLength: 1000 },
        },
      },
    },
  }, async (req, reply) => {
    const site = await ownedSite(req, req.body.websiteId);
    if (!site) return notFound(reply);
    if (!site.verifiedAt) return reply.code(403).send({ error: 'Verify domain ownership first', code: 'NOT_VERIFIED' });
    let url = null;
    if (req.body.url) {
      url = normalize(req.body.url);
      if (!url || !sameSite(site.domain, new URL(url).hostname)) return reply.code(400).send({ error: 'URL is not on your verified domain', code: 'WRONG_DOMAIN' });
    }
    const request = await db.removalRequest.create({ data: { websiteId: site.id, url, reason: req.body.reason } });
    await auditReq(db, req, 'webmaster.removal.request', url || site.domain);
    return reply.code(201).send({ request: { ...request, id: Number(request.id) } });
  });

  app.get('/api/v1/webmaster/removal-requests', guard, async req => {
    const sites = await db.website.findMany({ where: { userId: req.session.user.id }, select: { id: true, domain: true } });
    const ids = sites.map(s => s.id);
    const rows = await db.removalRequest.findMany({ where: { websiteId: { in: ids } }, orderBy: { createdAt: 'desc' }, take: 100 });
    const domains = Object.fromEntries(sites.map(s => [s.id, s.domain]));
    return { requests: rows.map(r => ({ ...r, id: Number(r.id), domain: domains[r.websiteId] })) };
  });

  // ----- Search performance (impressions from the analytics index) -----
  app.get('/api/v1/webmaster/performance', { ...guard, schema: { querystring: { type: 'object', properties: { websiteId: { type: 'integer', minimum: 1 } }, required: ['websiteId'] } } }, async (req, reply) => {
    const site = await ownedSite(req, req.query.websiteId);
    if (!site) return notFound(reply);
    try {
      const { body } = await os.search({
        index: NAMES.analytics,
        size: 0,
        body: {
          query: { bool: { filter: [{ range: { createdAt: { gte: 'now-30d' } } }, { term: { domains: site.domain } }] } },
          aggs: {
            total: { value_count: { field: 'query' } },
            withExternal: { filter: { range: { externalCount: { gt: 0 } } } },
            topQueries: { terms: { field: 'normalized', size: 10 } },
          },
        },
      });
      return {
        domain: site.domain,
        window: '30d',
        impressions: body.hits.total?.value ?? 0,
        topQueries: (body.aggregations?.topQueries?.buckets || []).map(b => ({ query: b.key, count: b.doc_count })),
        note: 'Impressions count searches where at least one page from this domain appeared in the top 20 internal results.',
      };
    } catch {
      return { domain: site.domain, window: '30d', impressions: 0, topQueries: [] };
    }
  });
}

