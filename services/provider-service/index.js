import IORedis from 'ioredis';
import { redisConn, sha, normalize, normalizeQuery } from '../../packages/shared/index.js';
import { duckduckgo } from './duckduckgo.js';

let redis = null;
try {
  redis = new IORedis({
    ...redisConn,
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    connectTimeout: 1500,
  });
  redis.on('error', () => {});
} catch {
  redis = null;
}

async function ensureRedis() {
  if (!redis) return null;
  try {
    if (redis.status === 'wait') await redis.connect();
    return redis;
  } catch {
    return null;
  }
}
async function cacheGet(key) {
  const r = await ensureRedis();
  if (!r) return null;
  try {
    const v = await r.get(key);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}
async function cacheSet(key, value, ttl) {
  const r = await ensureRedis();
  if (!r) return;
  try {
    await r.set(key, JSON.stringify(value), 'EX', Math.max(30, ttl));
  } catch {}
}
async function rateAllowed(name, limit) {
  if (!limit) return true;
  const r = await ensureRedis();
  if (!r) return true;
  try {
    const key = `provider:${name}:rate:${Math.floor(Date.now() / 60_000)}`;
    const n = await r.incr(key);
    if (n === 1) await r.expire(key, 65);
    return n <= limit;
  } catch {
    return true;
  }
}

// External providers. Each one is independent, optional and clearly attributed.
export const PROVIDERS = [
  {
    name: 'duckduckgo',
    label: 'DuckDuckGo',
    envFlag: 'DDG_ENABLED',
    ratePerMin: () => +(process.env.DDG_RATE_PER_MIN || 30),
    cacheTtl: () => +(process.env.DDG_CACHE_TTL_SEC || 3600),
    search: q => duckduckgo(q),
  },
];

// External providers are ON by default so a new NexWeb instance gives useful
// results while its own index is still growing. Set DDG_ENABLED=false to turn
// the provider off. The admin dashboard can override this setting.
export function defaultProviderSettings() {
  const out = {};
  for (const p of PROVIDERS) out[p.name] = process.env[p.envFlag] !== 'false';
  return out;
}

export function isProviderEnabled(provider, overrides = {}) {
  if (typeof overrides?.[provider.name] === 'boolean') return overrides[provider.name];
  return process.env[provider.envFlag] !== 'false';
}

// Remove URLs that already exist in NexWeb's internal results.
export function dedupeExternal(internalUrls, external) {
  const seen = new Set();
  for (const u of internalUrls) seen.add(normalize(u) || u);
  const out = [];
  for (const r of external) {
    const url = normalize(r.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({ ...r, url });
  }
  return out;
}

// Query all enabled providers. A provider failure never throws.
export async function externalSearch(query, excludeUrls = [], { overrides = {}, only = null } = {}) {
  const q = normalizeQuery(query);
  const excluded = new Set(excludeUrls.map(u => normalize(u) || u));
  const results = [];
  const providers = [];

  for (const p of PROVIDERS) {
    if (only && p.name !== only) continue;
    if (!isProviderEnabled(p, overrides)) {
      providers.push({ name: p.name, label: p.label, status: 'disabled', count: 0, cached: false });
      continue;
    }
    const cacheKey = `provider:${p.name}:q:${sha(q.toLowerCase())}`;
    let items = await cacheGet(cacheKey);
    let cached = Array.isArray(items);
    let status = 'ok';
    if (!cached) {
      if (!(await rateAllowed(p.name, p.ratePerMin()))) {
        providers.push({ name: p.name, label: p.label, status: 'rate_limited', count: 0, cached: false });
        continue;
      }
      try {
        const raw = await p.search(q);
        items = raw.map(r => {
          const url = normalize(r.url);
          if (!url) return null;
          return {
            url,
            title: String(r.title || url).slice(0, 300),
            description: String(r.description || '').slice(0, 500),
            domain: new URL(url).hostname,
            source: p.name,
            provider: p.label,
            external: true,
          };
        }).filter(Boolean);
        await cacheSet(cacheKey, items, p.cacheTtl());
      } catch (e) {
        status = e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'error';
        items = [];
      }
    }
    const fresh = (items || []).filter(r => !excluded.has(r.url));
    results.push(...fresh);
    providers.push({ name: p.name, label: p.label, status, count: fresh.length, cached });
  }
  return { results, providers };
}
