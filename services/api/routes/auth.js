import { verifyPassword, createSession, clearSessionCookies, getSession, publicUser, SESSION_COOKIE } from '../auth.js';
import { auditReq } from '../audit.js';
import { sha } from '../../../packages/shared/index.js';

const RATE = { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } };

// Search does not need an account. Accounts exist only for the admin and
// webmaster portals. New accounts are created by an admin in the admin
// dashboard, or the first admin is created from ADMIN_EMAIL / ADMIN_PASSWORD.
export default async function authRoutes(app) {
  const db = app.db;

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
