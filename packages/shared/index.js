export * from './url.js';
export * from './net.js';
export * from './simhash.js';
export * from './text.js';
export * from './indexes.js';
export * from './settings.js';
export * from './crypto.js';

function parseRedisUrl(value) {
  const u = new URL(value);
  const conn = { host: u.hostname, port: +(u.port || 6379) };
  if (u.username) conn.username = decodeURIComponent(u.username);
  if (u.password) conn.password = decodeURIComponent(u.password);
  if (u.protocol === 'rediss:') conn.tls = {};
  return conn;
}

// REDIS_URL (for example rediss://default:pass@host:6379 from Upstash) wins over
// REDIS_HOST/REDIS_PORT. rediss:// enables TLS automatically.
export const redisConn = process.env.REDIS_URL
  ? parseRedisUrl(process.env.REDIS_URL)
  : {
      host: process.env.REDIS_HOST || 'localhost',
      port: +(process.env.REDIS_PORT || 6379),
      ...(process.env.REDIS_PASSWORD ? { password: process.env.REDIS_PASSWORD } : {}),
    };
