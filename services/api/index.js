import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import limit from '@fastify/rate-limit';
import { PrismaClient } from '@prisma/client';
import { ensureIndexes } from '../../packages/shared/index.js';
import { ensureAdminSeed, validApiKey } from './auth.js';
import authRoutes from './routes/auth.js';
import searchRoutes from './routes/search.js';
import crawlerRoutes from './routes/crawler.js';
import webmasterRoutes from './routes/webmaster.js';
import adminRoutes from './routes/admin.js';

const app = Fastify({
  logger: { level: process.env.LOG_LEVEL || 'info' },
  trustProxy: process.env.TRUST_PROXY === 'true',
  bodyLimit: 256 * 1024,
});
const db = new PrismaClient();
app.decorate('db', db);

await app.register(helmet, { contentSecurityPolicy: false });

// Strict CORS: only explicit origins from WEB_ORIGIN. The bundled Next.js app
// reaches the API through its own same-origin proxy, so CORS stays closed by default.
const origins = (process.env.WEB_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);
await app.register(cors, origins.length
  ? { origin: origins, credentials: true, methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'], allowedHeaders: ['content-type', 'x-csrf-token', 'x-api-key'] }
  : { origin: false });

await app.register(cookie);
await app.register(limit, {
  max: 600,
  timeWindow: '1 minute',
  allowList: req => validApiKey(req),
});

app.setErrorHandler((err, req, reply) => {
  if (err.validation) {
    return reply.code(400).send({ error: 'Invalid request: ' + (err.validation[0]?.message || err.message), code: 'VALIDATION_ERROR' });
  }
  if (err.statusCode && err.statusCode < 500) {
    return reply.code(err.statusCode).send({ error: err.message, code: err.code || 'BAD_REQUEST' });
  }
  req.log.error(err);
  return reply.code(500).send({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
});
app.setNotFoundHandler((req, reply) => reply.code(404).send({ error: 'Not found', code: 'NOT_FOUND' }));

await app.register(authRoutes);
await app.register(searchRoutes);
await app.register(crawlerRoutes);
await app.register(webmasterRoutes);
await app.register(adminRoutes);

await ensureAdminSeed(db, app.log);
try {
  await ensureIndexes();
} catch (e) {
  app.log.error('OpenSearch index setup failed: ' + e.message);
}

await app.listen({ host: '0.0.0.0', port: 4000 });
