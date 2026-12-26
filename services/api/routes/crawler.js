import { seedsQueue, crawlQueue } from '../queues.js';
import { requireAdmin } from '../auth.js';
import { auditReq } from '../audit.js';
import { normalize } from '../../../packages/shared/index.js';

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

  app.get('/api/v1/crawler/status', guard, async () => ({
    paused: await crawlQueue.isPaused(),
    queue: await crawlQueue.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed', 'paused'),
    seeds: await seedsQueue.getJobCounts('waiting', 'active', 'failed'),
    workers: (await crawlQueue.getWorkers()).length,
    pages: await db.discoveredUrl.groupBy({ by: ['status'], _count: { _all: true } }),
  }));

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
