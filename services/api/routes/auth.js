import { hashPassword, verifyPassword, createSession, clearSessionCookies, getSession, publicUser, SESSION_COOKIE } from '../auth.js';
import { auditReq } from '../audit.js';
import { sha } from '../../../packages/shared/index.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RATE = { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } };

export default async function authRoutes(app) {
  const db = app.db;

  app.post('/api/v1/auth/register', {
    ...RATE,
    schema: {
      body: {
        type: 'object', required: ['email', 'password'], additionalProperties: false,
        properties: {
          email: { type: 'string', minLength: 3, maxLength: 255 },
          password: { type: 'string', minLength: 1, maxLength: 200 },
          name: { type: 'string', maxLength: 120 },
        },
      },
    },
  }, async (req, reply) => {
    const email = String(req.body.email).trim().toLowerCase();
    const password = String(req.body.password);
    if (!EMAIL_RE.test(email)) return reply.code(400).send({ error: 'Enter a valid email address', code: 'INVALID_EMAIL' });
    if (password.length < 10) return reply.code(400).send({ error: 'Password must be at least 10 characters', code: 'WEAK_PASSWORD' });
    const exists = await db.user.findUnique({ where: { email } });
    if (exists) return reply.code(409).send({ error: 'An account with this email already exists', code: 'EMAIL_TAKEN' });
    const user = await db.user.create({
      data: { email, name: String(req.body.name || '').trim().slice(0, 120) || null, passwordHash: await hashPassword(password), role: 'webmaster' },
    });
    await createSession(db, req, reply, user);
    req.session = { user };
    await auditReq(db, req, 'auth.register', email);
    return reply.code(201).send({ user: publicUser(user) });
  });

  app.post('/api/v1/auth/login', {
    ...RATE,
    schema: {
      body: {
        type: 'object', required: ['email', 'password'], additionalProperties: false,
        properties: { email: { type: 'string', maxLength: 255 }, password: { type: 'string', maxLength: 200 } },
      },
    },
  }, async (req, reply) => {
    const email = String(req.body.email).trim().toLowerCase();
    const user = await db.user.findUnique({ where: { email } });
    const ok = user && user.status === 'active' && (await verifyPassword(user.passwordHash, String(req.body.password)));
    if (!ok) return reply.code(401).send({ error: 'Wrong email or password', code: 'BAD_CREDENTIALS' });
    await createSession(db, req, reply, user);
    req.session = { user };
    await auditReq(db, req, 'auth.login', email);
    return { user: publicUser(user) };
  });

  app.post('/api/v1/auth/logout', async (req, reply) => {
    const token = req.cookies?.[SESSION_COOKIE];
    if (token) await db.userSession.deleteMany({ where: { id: sha(token) } }).catch(() => {});
    clearSessionCookies(reply);
    return { ok: true };
  });

  app.get('/api/v1/auth/me', async (req, reply) => {
    const session = await getSession(req);
    if (!session) return reply.code(401).send({ error: 'Not signed in', code: 'UNAUTHENTICATED' });
    return { user: publicUser(session.user) };
  });
}
