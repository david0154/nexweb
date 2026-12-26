import { seedsQueue, crawlQueue } from '../queues.js';
import { requireAdmin } from '../auth.js';
import { auditReq } from '../audit.js';
import { normalize } from '../../../packages/shared/index.js';
import { ingestCommonCrawl, patternsFromDomains } from '../../../services/common-crawl/index.js';
import { ingestDiscovery, DISCOVERY_TERMS } from '../../../services/discovery/index.js';

export default async function crawlerRoutes(app) {
  const db = app.db;
  const guard = { preHandler: requireAdmin };

  app.post('/api/v1/crawler/seeds', {
    ...guard,
    schema: {
      body: {
        type: 'object', required: ['urls'], additionalProperties: false,
        properties: { urls: { type: 'array', maxItems: 100, items: { type: 'string', maxLength: 2000 } } },
      },
    },
  }, async req => {
    const urls = req.body.urls.map(u => normalize(u)).filter(Boolean);
    for (const url of urls) {
      await seedsQueue.add('seed', { url, source: 'admin' }, { removeOnComplete: true, removeOnFail: 200 });
    }
    await auditReq(db, req, 'crawler.seeds', `${urls.length} urls`, { urls: urls.slice(0, 20) });
    return { queued: urls.length };
  });

  app.get('/api/v1/crawler/status', guard, async () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [paused, queueCounts, seedCounts, workers, pagesByStatus, crawledToday, indexedTotal, failedTotal, domainsTotal, topDomains] = await Promise.all([
      crawlQueue.isPaused(),
      crawlQueue.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed', 'paused'),
      seedsQueue.getJobCounts('waiting', 'active', 'failed'),
      crawlQueue.getWorkers().then(w => w.length).catch(() => 0),
      db.discoveredUrl.groupBy({ by: ['status'], _count: { _all: true } }),
      db.discoveredUrl.count({ where: { status: 'indexed', crawledAt: { gte: today } } }).catch(() => 0),
      db.discoveredUrl.count({ where: { status: 'indexed' } }).catch(() => 0),
      db.discoveredUrl.count({ where: { status: 'failed' } }).catch(() => 0),
      db.discoveredUrl.groupBy({ by: ['domain'], _count: { _all: true } }).then(r => r.length).catch(() => 0),
      db.discoveredUrl.groupBy({ by: ['domain'], _count: { _all: true }, _sum: { qualityScore: true } }).then(r => r.sort((a, b) => b._count._all - a._count._all).slice(0, 10)).catch(() => []),
    ]);
    return {
      paused,
      queue: queueCounts,
      seeds: seedCounts,
      workers,
      pages: pagesByStatus,
      crawledToday,
      indexedTotal,
      failedTotal,
      domainsTotal,
      topDomains: topDomains.map(d => ({ domain: d.domain, pages: d._count._all })),
      lastCrawl: new Date().toISOString(),
    };
  });

  app.get('/api/v1/crawler/queue', {
    ...guard,
    schema: {
      querystring: {
        type: 'object', additionalProperties: false,
        properties: { status: { type: 'string', enum: ['waiting', 'active', 'failed', 'delayed'], default: 'failed' } },
      },
    },
  }, async req => {
    const jobs = await crawlQueue.getJobs([req.query.status], 0, 49, false);
    return {
      status: req.query.status,
      jobs: jobs.filter(Boolean).map(j => ({
        id: j.id, name: j.name, url: j.data?.url || null, depth: j.data?.depth ?? 0,
        attempts: j.attemptsMade, failedReason: j.failedReason || null, timestamp: j.timestamp,
      })),
    };
  });

  app.post('/api/v1/crawler/common-crawl', {
    ...guard,
    schema: {
      body: {
        type: 'object', additionalProperties: false,
        properties: {
          domains: { type: 'array', maxItems: 50, items: { type: 'string', maxLength: 253 } },
          patterns: { type: 'array', maxItems: 50, items: { type: 'string', maxLength: 256 } },
          limit: { type: 'integer', minimum: 1, maximum: 500, default: 50 },
        },
      },
    },
  }, async (req, reply) => {
    const domains = req.body?.domains || [];
    const patterns = req.body?.patterns || [];
    const limit = req.body?.limit || 50;
    try {
      const result = await ingestCommonCrawl({
        domains,
        patterns,
        limitPerPattern: limit,
        normalizeFn: normalize,
        enqueueFn: async (url, source) => { await seedsQueue.add('seed', { url, source }, { removeOnComplete: true, removeOnFail: 200 }); },
      });
      await auditReq(db, req, 'crawler.commoncrawl', `${result.enqueued} urls`, { domains, patterns, limit });
      return { enqueued: result.enqueued, urls: result.urls.slice(0, 50) };
    } catch (e) {
      return reply.code(500).send({ error: 'Common Crawl ingestion failed', code: 'COMMON_CRAWL_FAILED', message: e.message });
    }
  });

  app.post('/api/v1/crawler/discovery', {
    ...guard,
    schema: {
      body: {
        type: 'object', additionalProperties: false,
        properties: {
          terms: { type: 'array', maxItems: 100, items: { type: 'string', maxLength: 100 } },
          maxTerms: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
        },
      },
    },
  }, async (req, reply) => {
    const terms = req.body?.terms || DISCOVERY_TERMS;
    const maxTerms = req.body?.maxTerms || 30;
    try {
      const result = await ingestDiscovery({
        terms,
        maxTerms,
        normalizeFn: normalize,
        enqueueFn: async (url, source) => { await seedsQueue.add('seed', { url, source }, { removeOnComplete: true, removeOnFail: 200 }); },
      });
      await auditReq(db, req, 'crawler.discovery', `${result.enqueued} urls`, { terms: terms.slice(0, 10), maxTerms });
      return { enqueued: result.enqueued, urls: result.urls.slice(0, 50) };
    } catch (e) {
      return reply.code(500).send({ error: 'Discovery failed', code: 'DISCOVERY_FAILED', message: e.message });
    }
  });

  app.post('/api/v1/crawler/pause', guard, async req => {
    await crawlQueue.pause();
    await seedsQueue.pause();
    await db.systemSetting.upsert({ where: { key: 'crawler_enabled' }, create: { key: 'crawler_enabled', value: 'false' }, update: { value: 'false' } }).catch(() => {});
    await auditReq(db, req, 'crawler.pause');
    return { paused: true };
  });

  app.post('/api/v1/crawler/resume', guard, async req => {
    await crawlQueue.resume();
    await seedsQueue.resume();
    await db.systemSetting.upsert({ where: { key: 'crawler_enabled' }, create: { key: 'crawler_enabled', value: 'true' }, update: { value: 'true' } }).catch(() => {});
    await auditReq(db, req, 'crawler.resume');
    return { paused: false };
  });
}
