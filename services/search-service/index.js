import { os, NAMES, INDEX, normalizeQuery, sha, tokenize } from '../../packages/shared/index.js';
import { rankResults } from '../ranking-service/index.js';

export const PAGE_SIZE = 10;
const MAX_PAGE = 20;
const TIME_RANGES = { day: 'now-1d', week: 'now-7d', month: 'now-30d', year: 'now-365d' };
const SAFE_SPAM_LIMIT = { moderate: 0.85, strict: 0.5 };
const SEARCH_FIELDS = [
  'title^4', 'title.en^4',
  'headings^2', 'headings.en^2',
  'description^2', 'description.en^2',
  'text', 'text.en',
  'domain^5', 'url^3',
];

// Only clear website names get a bare-name domain boost. Other one-word
// searches, such as "news" or "python", keep normal keyword ranking.
const BARE_WEBSITE_DOMAINS = {
  youtube: ['youtube.com', 'www.youtube.com'],
  facebook: ['facebook.com', 'www.facebook.com'],
  github: ['github.com', 'www.github.com'],
  wikipedia: ['wikipedia.org', 'www.wikipedia.org'],
  nexuzy: ['nexuzy.in', 'www.nexuzy.in'],
  devilone: ['devilone.in', 'www.devilone.in'],
  hypechats: ['hypechats.com', 'www.hypechats.com'],
  hotelrajsonia: ['hotelrajsonia.in', 'www.hotelrajsonia.in'],
};

// Build the OpenSearch DSL for an internal search. Exported for tests.
export function buildSearchQuery({ q, lang = '', region = '', time = '', safe = 'moderate', category = 'all', fuzzy = false }) {
  const terms = String(q).trim().split(/\s+/).filter(Boolean);
  const isSingleWord = terms.length === 1;
  // For a single-word query, match on title, headings, domain and url only.
  // Matching on body text returns pages that merely mention the word, which
  // makes results such as "youtube" show unrelated BBC or GitHub pages.
  const fields = isSingleWord
    ? ['title^4', 'title.en^4', 'headings^2', 'headings.en^2', 'domain^5', 'url^3']
    : SEARCH_FIELDS;
  const multiMatch = {
    query: q,
    fields,
    type: 'best_fields',
    operator: 'or',
    minimum_should_match: '60%',
    ...(fuzzy ? { fuzziness: 'AUTO', minimum_should_match: '50%' } : { minimum_should_match: isSingleWord ? '100%' : '40%' }),
  };
  const filter = [];
  const siteQuery = String(q).toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  const siteShould = siteQuery.includes('.') ? [
    { term: { domain: siteQuery } },
    { term: { domain: siteQuery.replace(/^www\./, '') } },
    { term: { url: `https://${siteQuery}/` } },
    { term: { url: `https://www.${siteQuery}/` } },
  ] : [];
  // A one-word query can be a bare website name, such as "youtube". Boost its
  // common .com domain, but keep normal text matches in the result set.
  const bareName = siteQuery.replace(/^www\./, '');
  const knownDomains = BARE_WEBSITE_DOMAINS[bareName] || [];
  const bareDomainShould = knownDomains.map(domain => ({
    term: { domain: { value: domain, boost: 20 } },
  }));
  const phraseShould = q.trim().split(/\s+/).length > 1 ? [
    { match_phrase: { title: { query: q, boost: 4 } } },
    { match_phrase: { description: { query: q, boost: 2 } } },
    { match_phrase: { text: { query: q, boost: 1.5 } } },
  ] : [];
  if (lang) filter.push({ term: { language: lang } });
  if (region) filter.push({ term: { tld: '.' + String(region).replace(/^\./, '').toLowerCase() } });
  if (time && TIME_RANGES[time]) filter.push({ range: { crawledAt: { gte: TIME_RANGES[time] } } });
  if (category && category !== 'all') filter.push({ term: { category } });

  const must_not = [];
  if (safe === 'moderate' || safe === 'strict') {
    must_not.push({ term: { adult: true } });
    must_not.push({ range: { spamScore: { gte: SAFE_SPAM_LIMIT[safe] } } });
  }
  const should = [...siteShould, ...bareDomainShould, ...phraseShould];
  // For bare website names (youtube, facebook, ...), require at least one
  // should-clause match so only pages from that domain are returned.
  // This prevents unrelated pages that merely mention the word from appearing.
  const minShould = bareDomainShould.length > 0 ? 1 : 0;
  return { bool: { must: [{ multi_match: multiMatch }], ...(should.length ? { should, minimum_should_match: minShould } : {}), filter, must_not } };
}

async function fetchCandidates({ q, page, lang, region, time, safe, category, fuzzy }) {
  const wanted = Math.min(Math.max(page, 1) * PAGE_SIZE + 20, 200);
  try {
    const { body } = await os.search({
      index: INDEX,
      body: {
        from: 0,
        size: wanted,
        track_total_hits: true,
        _source: ['url', 'domain', 'title', 'description', 'headings', 'language', 'category', 'qualityScore', 'spamScore', 'crawledAt', 'lastModified', 'tld'],
        query: buildSearchQuery({ q, lang, region, time, safe, category, fuzzy }),
      },
    });
    return body;
  } catch (e) {
    // OpenSearch may be unavailable. Return empty results instead of crashing.
    return { hits: { total: { value: 0 }, hits: [] } };
  }
}

// Load link-graph and domain signals for the candidate set.
async function enrich(hits) {
  const urls = hits.map(h => h._source.url).filter(Boolean);
  const domains = [...new Set(hits.map(h => h._source.domain).filter(Boolean))];
  const urlSignals = new Map();
  const domainSignals = new Map();
  try {
    if (urls.length) {
      const { body } = await os.search({
        index: NAMES.links,
        size: 0,
        body: {
          query: { bool: { filter: [{ terms: { targetUrl: urls } }, { term: { nofollow: false } }] } },
          aggs: { byTarget: { terms: { field: 'targetUrl', size: urls.length } } },
        },
      });
      for (const b of body.aggregations?.byTarget?.buckets || []) urlSignals.set(b.key, { incomingLinks: b.doc_count });
    }
    if (domains.length) {
      const { body } = await os.mget({ index: NAMES.domains, body: { ids: domains } });
      for (const d of body.docs || []) {
        if (d.found) domainSignals.set(d._id, { domainIncoming: d._source.incomingLinks || 0, domainReputation: d._source.reputation || 0 });
      }
    }
  } catch {
    // Ranking signals are optional; search still works without them.
  }
  return hits.map(h => ({
    ...h._source,
    bm25: h._score,
    signals: { ...(urlSignals.get(h._source.url) || {}), ...(domainSignals.get(h._source.domain) || {}) },
  }));
}

async function recordAnalytics({ q, page, total, external, tookMs, lang, domains = [] }) {
  const normalized = q.toLowerCase();
  try {
    await os.index({
      index: NAMES.analytics,
      body: {
        query: q,
        normalized,
        resultCount: total,
        externalCount: external.length,
        page,
        lang: lang || null,
        tookMs,
        domains: [...new Set(domains.filter(Boolean))].slice(0, 20),
        createdAt: new Date(),
      },
    });
  } catch {}
  if (normalized.length >= 3 && normalized.length <= 80) {
    try {
      await os.update({
        index: NAMES.suggestions,
        id: 'query:' + sha(normalized),
        retry_on_conflict: 3,
        body: {
          script: {
            source: 'ctx._source.weight = (ctx._source.weight ?: 0) + 2; ctx._source.updatedAt = params.now;',
            params: { now: new Date().toISOString() },
          },
          upsert: { text: normalized, type: 'query', weight: 2, updatedAt: new Date().toISOString(), suggest: { input: [normalized], weight: 2 } },
        },
      });
    } catch {}
  }
}

// Main search flow: NexWeb index first, ranked by the NexWeb ranking service,
// then optional external providers as clearly separated supplementary results.
export async function searchWeb({
  q: rawQuery, page = 1, lang = '', region = '', time = '', safe = 'moderate',
  category = 'all',
}) {
  const started = Date.now();
  const q = normalizeQuery(rawQuery);
  if (!q) {
    const e = new Error('Query is required');
    e.code = 'QUERY_REQUIRED';
    e.statusCode = 400;
    throw e;
  }
  const pageNum = Math.max(1, Math.min(MAX_PAGE, Number(page) || 1));

  let body = await fetchCandidates({ q, page: pageNum, lang, region, time, safe, category });
  let total = body.hits?.total?.value ?? 0;
  let correctedQuery = null;
  // Try fuzzy matching when few or no results are found.
  if (total < 5 && q.length >= 2) {
    const fuzzyBody = await fetchCandidates({ q, page: pageNum, lang, region, time, safe, category, fuzzy: true });
    const fuzzyTotal = fuzzyBody.hits?.total?.value ?? 0;
    if (fuzzyTotal > total) {
      body = fuzzyBody;
      total = fuzzyTotal;
      correctedQuery = q;
    }
  }
  // If still few results, try a shorter prefix of the query.
  if (total < 3 && q.length >= 4) {
    const prefix = q.slice(0, Math.max(3, Math.floor(q.length * 0.6)));
    const prefixBody = await fetchCandidates({ q: prefix, page: pageNum, lang, region, time, safe, category });
    const prefixTotal = prefixBody.hits?.total?.value ?? 0;
    if (prefixTotal > total) {
      body = prefixBody;
      total = prefixTotal;
      correctedQuery = q;
    }
  }

  const candidates = await enrich(body.hits.hits);
  const ranked = rankResults(q, candidates, { lang });
  let results = ranked.slice((pageNum - 1) * PAGE_SIZE, pageNum * PAGE_SIZE).map(r => ({
    url: r.url,
    domain: r.domain,
    category: r.category || 'all',
    title: r.title || r.url,
    description: r.description || '',
    language: r.language || '',
    crawledAt: r.crawledAt || null,
    source: 'nexweb',
    external: false,
    score: r.score,
    signals: r.signals,
  }));

  // Public search uses only the NexWeb index. Supplementary provider results
  // are not returned to the public search page.
  const external = [];
  const externalProviders = [];
  const externalStatus = 'disabled';

  const tookMs = Date.now() - started;
  recordAnalytics({ q, page: pageNum, total, external, tookMs, lang, domains: results.map(r => r.domain) }).catch(() => {});

  return {
    query: q,
    page: pageNum,
    pageSize: PAGE_SIZE,
    total,
    tookMs,
    correctedQuery,
    results,
    external,
    externalProviders,
    externalStatus,
  };
}

// Autocomplete from the suggestions index (titles, headings and past queries).
export async function suggest(prefix) {
  const q = normalizeQuery(prefix).toLowerCase();
  if (q.length < 2) return [];
  try {
    const { body } = await os.search({
      index: NAMES.suggestions,
      body: {
        _source: false,
        suggest: {
          s: {
            prefix: q,
            completion: { field: 'suggest', size: 8, skip_duplicates: true, fuzzy: { fuzziness: 1 } },
          },
        },
      },
    });
    const options = body.suggest?.s?.[0]?.options || [];
    return [...new Set(options.map(o => o.text).filter(t => t && t.toLowerCase() !== q))].slice(0, 8);
  } catch {
    return [];
  }
}

export async function osHealth() {
  try {
    const { body } = await os.cluster.health();
    return { status: body.status, cluster: body.cluster_name, nodes: body.number_of_nodes };
  } catch (e) {
    return { status: 'down', error: e.message };
  }
}

export { tokenize };
