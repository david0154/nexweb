import { os, NAMES, INDEX, normalizeQuery, sha, tokenize } from '../../packages/shared/index.js';
import { rankResults } from '../ranking-service/index.js';
import { externalSearch, dedupeExternal, defaultProviderSettings } from '../provider-service/index.js';

export const PAGE_SIZE = 10;
const MAX_PAGE = 20;
const TIME_RANGES = { day: 'now-1d', week: 'now-7d', month: 'now-30d', year: 'now-365d' };
const SAFE_SPAM_LIMIT = { moderate: 0.85, strict: 0.5 };
const SEARCH_FIELDS = [
  'title^4', 'title.en^4',
  'headings^2', 'headings.en^2',
  'description^2', 'description.en^2',
  'text', 'text.en',
];

// Build the OpenSearch DSL for an internal search. Exported for tests.
export function buildSearchQuery({ q, lang = '', region = '', time = '', safe = 'moderate', fuzzy = false }) {
  const multiMatch = {
    query: q,
    fields: SEARCH_FIELDS,
    type: 'best_fields',
    operator: 'or',
    minimum_should_match: '60%',
    ...(fuzzy ? { fuzziness: 'AUTO', minimum_should_match: '70%' } : {}),
  };
  const filter = [];
  if (lang) filter.push({ term: { language: lang } });
  if (region) filter.push({ term: { tld: '.' + String(region).replace(/^\./, '').toLowerCase() } });
  if (time && TIME_RANGES[time]) filter.push({ range: { crawledAt: { gte: TIME_RANGES[time] } } });

  const must_not = [];
  if (safe === 'moderate' || safe === 'strict') {
    must_not.push({ term: { adult: true } });
    must_not.push({ range: { spamScore: { gte: SAFE_SPAM_LIMIT[safe] } } });
  }
  return { bool: { must: [{ multi_match: multiMatch }], filter, must_not } };
}

async function fetchCandidates({ q, page, lang, region, time, safe, fuzzy }) {
  const wanted = Math.min(Math.max(page, 1) * PAGE_SIZE + 20, 200);
  const { body } = await os.search({
    index: INDEX,
    body: {
      from: 0,
      size: wanted,
      track_total_hits: true,
      _source: ['url', 'domain', 'title', 'description', 'headings', 'language', 'qualityScore', 'spamScore', 'crawledAt', 'lastModified', 'tld'],
      query: buildSearchQuery({ q, lang, region, time, safe, fuzzy }),
    },
  });
  return body;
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
  category = 'all', providerOverrides = null, externalMinResults = null,
}) {
  const started = Date.now();
  const q = normalizeQuery(rawQuery);
  if (!q) {
    const e = new Error('Query is required');
    e.code = 'QUERY_REQUIRED';
    e.statusCode = 400;
    throw e;
  }
  if (category && category !== 'all') {
    const e = new Error('This search category is not available yet');
    e.code = 'CATEGORY_NOT_AVAILABLE';
    e.statusCode = 400;
    throw e;
  }
  const pageNum = Math.max(1, Math.min(MAX_PAGE, Number(page) || 1));

  // External providers run at the same time as the internal search, so early
  // NexWeb results come faster. They are used only on page 1 and only when the
  // internal index has fewer results than the threshold.
  const overrides = providerOverrides || defaultProviderSettings();
  const minInternal = externalMinResults != null ? externalMinResults : +(process.env.EXTERNAL_MIN_RESULTS || 10);
  const wantExternal = pageNum === 1 && Object.values(overrides || {}).some(Boolean);
  const externalPromise = wantExternal ? externalSearch(q, [], { overrides }).catch(() => null) : null;

  let body = await fetchCandidates({ q, page: pageNum, lang, region, time, safe });
  let total = body.hits.total?.value ?? 0;
  let correctedQuery = null;
  if (total === 0 && q.length >= 3) {
    const fuzzyBody = await fetchCandidates({ q, page: pageNum, lang, region, time, safe, fuzzy: true });
    const fuzzyTotal = fuzzyBody.hits.total?.value ?? 0;
    if (fuzzyTotal > 0) {
      body = fuzzyBody;
      total = fuzzyTotal;
      correctedQuery = q;
    }
  }

  const candidates = await enrich(body.hits.hits);
  const ranked = rankResults(q, candidates, { lang });
  let results = ranked.slice((pageNum - 1) * PAGE_SIZE, pageNum * PAGE_SIZE).map(r => ({
    url: r.url,
    domain: r.domain,
    title: r.title || r.url,
    description: r.description || '',
    language: r.language || '',
    crawledAt: r.crawledAt || null,
    source: 'nexweb',
    external: false,
    score: r.score,
    signals: r.signals,
  }));

  // External providers are supplementary only.
  let external = [];
  let externalProviders = [];
  let externalStatus = 'not_requested';
  if (pageNum === 1 && total < minInternal) {
    if (!wantExternal) {
      externalStatus = 'disabled';
    } else {
      const providerResult = await externalPromise;
      if (!providerResult) {
        externalStatus = 'unavailable';
      } else {
        external = dedupeExternal(results.map(r => r.url), providerResult.results);
        externalProviders = providerResult.providers;
        const enabled = providerResult.providers.some(p => p.status !== 'disabled');
        if (!enabled) externalStatus = 'disabled';
        else if (external.length) externalStatus = 'ok';
        else if (providerResult.providers.some(p => p.status === 'rate_limited')) externalStatus = 'rate_limited';
        else if (providerResult.providers.some(p => p.status === 'timeout' || p.status === 'error')) externalStatus = 'unavailable';
        else externalStatus = 'no_results';
      }
    }
  }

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
