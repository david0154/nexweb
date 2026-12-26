// Common Crawl integration. Common Crawl (commoncrawl.org) is a public, free
// web crawl dataset. NexWeb uses it as an extra source of seed URLs and as a
// fallback for pages that the own crawler has not yet reached.
//
// The Common Crawl CDX Index API returns JSON lines:
//   GET https://index.commoncrawl.org/{index-id}/index?url={pattern}&output=json
// Each line is a JSON object with at least a "url" field.
//
// Network calls are best-effort. If Common Crawl is slow or unavailable, the
// functions return empty results and never throw.

const COMMON_CRAWL_COLLINFO_URL = 'https://index.commoncrawl.org/collinfo.json';
const DEFAULT_TIMEOUT_MS = +(process.env.COMMON_CRAWL_TIMEOUT_MS || 15000);
const DEFAULT_INDEX = process.env.COMMON_CRAWL_INDEX || '';

// In-memory cache for the latest index id so we do not re-fetch collinfo on
// every request.
let cachedIndex = { id: null, until: 0 };

export function parseCollinfo(text) {
  try {
    const list = JSON.parse(text);
    if (!Array.isArray(list) || !list.length) return null;
    return list[0].id || null;
  } catch {
    return null;
  }
}

export async function getLatestIndexId({ fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  if (DEFAULT_INDEX) return DEFAULT_INDEX;
  if (cachedIndex.id && cachedIndex.until > Date.now()) return cachedIndex.id;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetchImpl(COMMON_CRAWL_COLLINFO_URL, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const text = await res.text();
    const id = parseCollinfo(text);
    if (id) cachedIndex = { id, until: Date.now() + 3_600_000 };
    return id;
  } catch {
    return null;
  }
}

// Parse a newline-delimited JSON (NDJSON) response from the CDX API.
export function parseCdxLines(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj.url === 'string') out.push(obj);
    } catch {
      // Skip malformed lines.
    }
  }
  return out;
}

export function buildCdxUrl(indexId, pattern, { limit = 100, fl = 'url,status,mime' } = {}) {
  const base = `https://index.commoncrawl.org/${indexId}/index`;
  const params = new URLSearchParams();
  params.set('url', pattern);
  params.set('output', 'json');
  params.set('limit', String(limit));
  params.set('fl', fl);
  return `${base}?${params.toString()}`;
}

export async function queryCdx({
  indexId,
  pattern,
  limit = 100,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  if (!indexId || !pattern) return [];
  const url = buildCdxUrl(indexId, pattern, { limit });
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetchImpl(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const text = await res.text();
    return parseCdxLines(text);
  } catch {
    return [];
  }
}

// Normalize and de-duplicate a list of CDX records into plain URLs.
export function extractUrls(records, normalizeFn) {
  const seen = new Set();
  const out = [];
  for (const r of records || []) {
    const raw = r?.url;
    if (typeof raw !== 'string') continue;
    // Only keep successful HTML pages when status is present.
    if (r.status && String(r.status) !== '200') continue;
    if (r.mime && !/html/i.test(r.mime)) continue;
    const url = typeof normalizeFn === 'function' ? normalizeFn(raw) : raw;
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

// Discover URLs from Common Crawl for a set of domain patterns.
// patterns: array of CDX url patterns, e.g. ['*.github.com/*', 'nexuzy.in/*']
export async function discoverUrls({
  patterns = [],
  limitPerPattern = 50,
  normalizeFn = null,
  indexId = null,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const id = indexId || (await getLatestIndexId({ fetchImpl, timeoutMs }));
  if (!id) return [];
  const all = [];
  const seen = new Set();
  for (const pattern of patterns) {
    const records = await queryCdx({ indexId: id, pattern, limit: limitPerPattern, fetchImpl, timeoutMs });
    const urls = extractUrls(records, normalizeFn);
    for (const u of urls) {
      if (seen.has(u)) continue;
      seen.add(u);
      all.push(u);
    }
  }
  return all;
}

// Build default CDX patterns from a list of seed domains.
export function patternsFromDomains(domains = []) {
  const out = [];
  for (const d of domains) {
    const clean = String(d).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
    if (!clean) continue;
    out.push(`${clean}/*`);
    out.push(`*.${clean}/*`);
  }
  return [...new Set(out)];
}

// Ingest Common Crawl URLs into a queue. Returns the number of URLs enqueued.
export async function ingestCommonCrawl({
  domains = [],
  patterns = [],
  limitPerPattern = 50,
  normalizeFn = null,
  enqueueFn = null,
  indexId = null,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const pats = patterns.length ? patterns : patternsFromDomains(domains);
  if (!pats.length) return { enqueued: 0, urls: [] };
  const urls = await discoverUrls({ patterns: pats, limitPerPattern, normalizeFn, indexId, fetchImpl, timeoutMs });
  let enqueued = 0;
  if (typeof enqueueFn === 'function') {
    for (const url of urls) {
      try {
        await enqueueFn(url, 'commoncrawl');
        enqueued++;
      } catch {
        // Ignore enqueue errors.
      }
    }
  }
  return { enqueued, urls };
}
