import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { redisConn } from '../../packages/shared/index.js';

const DEMO = process.env.DEMO_MODE === 'true';

// In DEMO_MODE there is no Redis. Queues and the ping return safe empty values
// so the admin dashboard works without Redis. Production needs real Redis.
const demoQueue = new Proxy({}, {
  get(_target, prop) {
    if (prop === 'getJobCounts') return async (...names) => Object.fromEntries(names.map(n => [n, 0]));
    if (prop === 'getWorkers') return async () => [];
    if (prop === 'isPaused') return async () => false;
    if (prop === 'getJobs') return async () => [];
    if (prop === 'getJob') return async () => null;
    if (prop === 'add') return async () => ({ id: 'demo' });
    return async () => undefined;
  },
});

let liveRedis = null;
if (!DEMO) {
  liveRedis = new IORedis({ ...redisConn, maxRetriesPerRequest: 1, connectTimeout: 2000 });
  liveRedis.on('error', () => {});
}

export const seedsQueue = DEMO ? demoQueue : new Queue('seeds', { connection: redisConn });
export const crawlQueue = DEMO ? demoQueue : new Queue('crawl', { connection: redisConn });
export const redis = DEMO ? { ping: async () => 'PONG', on() {} } : liveRedis;

export async function enqueueSeed(url, source = 'webmaster') {
  await seedsQueue.add('seed', { url, source }, { removeOnComplete: true, removeOnFail: 200 });
}
