import { Queue } from 'bullmq';
import IORedis from 'ioredis';
import { redisConn } from '../../packages/shared/index.js';

export const seedsQueue = new Queue('seeds', { connection: redisConn });
export const crawlQueue = new Queue('crawl', { connection: redisConn });
export const redis = new IORedis({ ...redisConn, maxRetriesPerRequest: 1, connectTimeout: 2000 });
redis.on('error', () => {});

export async function enqueueSeed(url, source = 'webmaster') {
  await seedsQueue.add('seed', { url, source }, { removeOnComplete: true, removeOnFail: 200 });
}
