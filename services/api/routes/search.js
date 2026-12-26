import { searchWeb, suggest, osHealth } from '../../search-service/index.js';
import { defaultProviderSettings } from '../../provider-service/index.js';
import { sha, parseMinExternalResults, parseSafeSearchDefault } from '../../../packages/shared/index.js';

export default async function searchRoutes(app) {
  const db = app.db;

  // Provider switches and search settings come from the database (changed in the
  // admin dashboard), with environment variables as the defaults. Cached for 30 s.
  let cache = { value: null, until: 0 };
  async function searchSettings() {
    if (cache.value && cache.until > Date.now()) return cache.value;
    const overrides = defaultProviderSettings();
    let minExternalResults = parseMinExternalResults(process.env.EXTERNAL_MIN_RESULTS, 10);
    let safeSearchDefault = parseSafeSearchDefault(process.env.SAFE_SEARCH_DEFAULT, 'moderate');
    try {
      const [providers, rows] = await Promise.all([
        db.providerSettings.findMany(),
        db.systemSetting.findMany({ where: { key: { in: ['external_min_results', 'safe_search_default'] } } }),
      ]);
      for (const row of providers) overrides[row.name] = row.enabled;
      const map = Object.fromEntries(rows.map(r => [r.key, r.value]));
      if (map.external_min_results != null) minExternalResults = parseMinExternalResults(map.external_min_results, minExternalResults);
      if (map.safe_search_default != null) safeSearchDefault = parseSafeSearchDefault(map.safe_search_default, safeSearchDefault);
    } catch {}
    cache = { value: { overrides, minExternalResults, safeSearchDefault }, until: Date.now() + 30_000 };
    return cache.value;
  }
  app.decorate('searchSettings', searchSettings);
  app.decorate('clearProviderCache', () => { cache = { value: null, until: 0 }; });

  app.get('/api/v1/search', {
    config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
    schema: {
      querystring: {
        type: 'object', required: ['q'], additionalProperties: false,
        properties: {
          q: { type: 'string', minLength: 1, maxLength: 200 },
          page: { type: 'integer', minimum: 1, maximum: 20, default: 1 },
          lang: { type: 'string', pattern: '^([a-z]{2})?$', default: '' },
          region: { type: 'string', pattern: '^(\\.?[a-z]{2,6})?$', default: '' },
          time: { type: 'string', enum: ['', 'day', 'week', 'month', 'year'], default: '' },
          safe: { type: 'string', enum: ['', 'off', 'moderate', 'strict'], default: '' },
          category: { type: 'string', enum: ['all', 'images', 'news', 'videos', 'maps', 'shopping', 'books'], default: 'all' },
        },
      },
    },
  }, async (req, reply) => {
    const { q, page, lang, region, time, safe, category } = req.query;
    const settings = await searchSettings();
    let data;
    try {
      data = await searchWeb({
        q, page, lang, region, time,
        safe: safe || settings.safeSearchDefault,
        category,
        providerOverrides: settings.overrides,
        externalMinResults: settings.minExternalResults,
      });
    } catch (e) {
      return reply.code(e.statusCode || 503).send({ error: e.statusCode ? e.message : 'Search is temporarily unavailable', code: e.code || 'SEARCH_FAILED' });
    }
    // Search analytics in MySQL (fire and forget).
    db.searchQuery.create({
      data: {
        query: q.slice(0, 200),
        normalized: q.toLowerCase().slice(0, 200),
        resultCount: data.total,
        externalCount: data.external.length,
        page,
        lang: lang || null,
        tookMs: data.tookMs,
        ipHash: sha(String(req.ip || '')),
      },
    }).catch(() => {});
    return data;
  });

  app.get('/api/v1/suggest', {
    config: { rateLimit: { max: 180, timeWindow: '1 minute' } },
    schema: {
      querystring: {
        type: 'object', required: ['q'], additionalProperties: false,
        properties: { q: { type: 'string', minLength: 1, maxLength: 100 } },
      },
    },
  }, async req => ({ suggestions: await suggest(req.query.q) }));

  app.get('/api/v1/search/health', async () => {
    const opensearch = await osHealth();
    const settings = await searchSettings();
    return {
      status: opensearch.status === 'down' ? 'degraded' : 'ok',
      opensearch,
      providers: settings.overrides,
      externalMinResults: settings.minExternalResults,
      safeSearchDefault: settings.safeSearchDefault,
    };
  });
}
