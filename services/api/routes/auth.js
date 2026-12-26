import { verifyPassword, createSession, clearSessionCookies, getSession, publicUser, SESSION_COOKIE, hashPassword, passwordError, newToken, EMAIL_VERIFICATION_HOURS, PASSWORD_RESET_HOURS, csrfOk } from '../auth.js';
import { sendVerificationEmail, sendPasswordResetEmail, sendPasswordChangedEmail } from '../mail.js';
import { randomInt } from 'node:crypto';
import { auditReq } from '../audit.js';
import { sha } from '../../../packages/shared/index.js';

const RATE = { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } };
const PUBLIC_RATE = { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } };
const emailSchema = { type: 'string', minLength: 3, maxLength: 255, pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$' };
const cleanEmail = value => String(value || '').trim().toLowerCase();
const captchaOk = (answer, expected) => Number(answer) === Number(expected);
const csrfOkForRoute = csrfOk;

// Search does not need an account. Accounts exist only for the admin and
// webmaster portals. New accounts are created by an admin in the admin
// dashboard, or the first admin is created from ADMIN_EMAIL / ADMIN_PASSWORD.
export default async function authRoutes(app) {
  const db = app.db;

  app.get('/api/v1/auth/register-challenge', { ...PUBLIC_RATE }, async () => {
    const a = randomInt(1, 10); const b = randomInt(1, 10);
    return { question: `What is ${a} + ${b}?`, answer: a + b };
  });

  app.post('/api/v1/auth/register', {
    ...PUBLIC_RATE,
    schema: { body: { type: 'object', required: ['name', 'email', 'password', 'confirmPassword', 'captchaAnswer', 'captchaExpected'], additionalProperties: false, properties: { name: { type: 'string', minLength: 2, maxLength: 120 }, email: emailSchema, password: { type: 'string', maxLength: 200 }, confirmPassword: { type: 'string', maxLength: 200 }, captchaAnswer: { type: 'integer' }, captchaExpected: { type: 'integer' } } } },
  }, async (req, reply) => {
    const { name, password, confirmPassword } = req.body;
    const email = cleanEmail(req.body.email);
    const error = passwordError(password);
    if (error) return reply.code(400).send({ error, code: 'WEAK_PASSWORD' });
    if (password !== confirmPassword) return reply.code(400).send({ error: 'Passwords do not match', code: 'PASSWORD_MISMATCH' });
    if (!captchaOk(req.body.captchaAnswer, req.body.captchaExpected)) return reply.code(400).send({ error: 'The bot check answer is not correct', code: 'CAPTCHA_FAILED' });
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) return reply.code(409).send({ error: 'An account with this email already exists', code: 'EMAIL_TAKEN' });
    const user = await db.user.create({ data: { name: String(name).trim(), email, passwordHash: await hashPassword(password), role: 'webmaster', status: 'active' } });
    const token = newToken();
    await db.emailVerificationToken.create({ data: { userId: user.id, tokenHash: token.hash, expiresAt: new Date(Date.now() + EMAIL_VERIFICATION_HOURS * 3600000) } });
    try { await sendVerificationEmail({ to: email, name: user.name, token: token.raw }); } catch (e) { await db.user.delete({ where: { id: user.id } }).catch(() => {}); return reply.code(503).send({ error: 'Registration email could not be sent. Please try again later.', code: 'EMAIL_UNAVAILABLE' }); }
    await auditReq(db, req, 'auth.register', email);
    return reply.code(201).send({ message: 'Account created. Check your email to verify it.', email });
  });

  app.post('/api/v1/auth/verify-email', { ...PUBLIC_RATE, schema: { body: { type: 'object', required: ['token'], additionalProperties: false, properties: { token: { type: 'string', minLength: 20, maxLength: 200 } } } } }, async (req, reply) => {
    const row = await db.emailVerificationToken.findUnique({ where: { tokenHash: sha(String(req.body.token)) }, include: { user: true } });
    if (!row || row.usedAt || row.expiresAt <= new Date()) return reply.code(400).send({ error: 'This verification link is invalid or expired', code: 'TOKEN_INVALID' });
    await db.$transaction([db.emailVerificationToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }), db.user.update({ where: { id: row.userId }, data: { emailVerifiedAt: new Date() } })]);
    return { message: 'Email verified. You can now sign in.' };
  });

  app.post('/api/v1/auth/resend-verification', { ...PUBLIC_RATE, schema: { body: { type: 'object', required: ['email'], additionalProperties: false, properties: { email: emailSchema } } } }, async (req, reply) => {
    const user = await db.user.findUnique({ where: { email: cleanEmail(req.body.email) } });
    if (user && !user.emailVerifiedAt) {
      await db.emailVerificationToken.deleteMany({ where: { userId: user.id, usedAt: null } });
      const token = newToken();
      await db.emailVerificationToken.create({ data: { userId: user.id, tokenHash: token.hash, expiresAt: new Date(Date.now() + EMAIL_VERIFICATION_HOURS * 3600000) } });
      await sendVerificationEmail({ to: user.email, name: user.name, token: token.raw });
    }
    return { message: 'If the account needs verification, a new email was sent.' };
  });

  app.post('/api/v1/auth/forgot-password', { ...PUBLIC_RATE, schema: { body: { type: 'object', required: ['email'], additionalProperties: false, properties: { email: emailSchema } } } }, async (req, reply) => {
    const user = await db.user.findUnique({ where: { email: cleanEmail(req.body.email) } });
    if (user && user.status === 'active') {
      await db.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } });
      const token = newToken();
      await db.passwordResetToken.create({ data: { userId: user.id, tokenHash: token.hash, expiresAt: new Date(Date.now() + PASSWORD_RESET_HOURS * 3600000) } });
      await sendPasswordResetEmail({ to: user.email, name: user.name, token: token.raw });
    }
    return { message: 'If an account exists for that email, password reset instructions were sent.' };
  });

  app.post('/api/v1/auth/reset-password', { ...PUBLIC_RATE, schema: { body: { type: 'object', required: ['token', 'password', 'confirmPassword'], additionalProperties: false, properties: { token: { type: 'string', minLength: 20, maxLength: 200 }, password: { type: 'string', maxLength: 200 }, confirmPassword: { type: 'string', maxLength: 200 } } } } }, async (req, reply) => {
    const error = passwordError(req.body.password);
    if (error) return reply.code(400).send({ error, code: 'WEAK_PASSWORD' });
    if (req.body.password !== req.body.confirmPassword) return reply.code(400).send({ error: 'Passwords do not match', code: 'PASSWORD_MISMATCH' });
    const row = await db.passwordResetToken.findUnique({ where: { tokenHash: sha(String(req.body.token)) }, include: { user: true } });
    if (!row || row.usedAt || row.expiresAt <= new Date()) return reply.code(400).send({ error: 'This reset link is invalid or expired', code: 'TOKEN_INVALID' });
    const passwordHash = await hashPassword(req.body.password);
    await db.$transaction([db.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }), db.user.update({ where: { id: row.userId }, data: { passwordHash } }), db.userSession.deleteMany({ where: { userId: row.userId } })]);
    await sendPasswordChangedEmail({ to: row.user.email, name: row.user.name }).catch(() => {});
    return { message: 'Password reset. You can now sign in.' };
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
    if (!user.emailVerifiedAt && user.role !== 'admin') return reply.code(403).send({ error: 'Verify your email before signing in. Use resend verification to get a new link.', code: 'EMAIL_NOT_VERIFIED' });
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

  app.post('/api/v1/auth/change-password', { ...RATE, schema: { body: { type: 'object', required: ['currentPassword', 'password', 'confirmPassword'], additionalProperties: false, properties: { currentPassword: { type: 'string', maxLength: 200 }, password: { type: 'string', maxLength: 200 }, confirmPassword: { type: 'string', maxLength: 200 } } } } }, async (req, reply) => {
    const session = await getSession(req);
    if (!session) return reply.code(401).send({ error: 'Sign in required', code: 'UNAUTHENTICATED' });
    if (!session.user.emailVerifiedAt) return reply.code(403).send({ error: 'Verify your email first', code: 'EMAIL_NOT_VERIFIED' });
    if (!csrfOkForRoute(req, session)) return reply.code(403).send({ error: 'Invalid CSRF token', code: 'CSRF_FAILED' });
    const error = passwordError(req.body.password);
    if (error) return reply.code(400).send({ error, code: 'WEAK_PASSWORD' });
    if (req.body.password !== req.body.confirmPassword) return reply.code(400).send({ error: 'Passwords do not match', code: 'PASSWORD_MISMATCH' });
    if (!(await verifyPassword(session.user.passwordHash, req.body.currentPassword))) return reply.code(400).send({ error: 'Current password is not correct', code: 'BAD_PASSWORD' });
    const user = await db.user.update({ where: { id: session.user.id }, data: { passwordHash: await hashPassword(req.body.password) } });
    await db.userSession.deleteMany({ where: { userId: user.id, id: { not: session.id } } });
    await sendPasswordChangedEmail({ to: user.email, name: user.name }).catch(() => {});
    return { message: 'Password changed. Other sessions were signed out.' };
  });

  app.patch('/api/v1/auth/profile', { ...RATE, schema: { body: { type: 'object', required: ['name'], additionalProperties: false, properties: { name: { type: 'string', minLength: 2, maxLength: 120 } } } } }, async (req, reply) => {
    const session = await getSession(req);
    if (!session) return reply.code(401).send({ error: 'Sign in required', code: 'UNAUTHENTICATED' });
    if (!csrfOkForRoute(req, session)) return reply.code(403).send({ error: 'Invalid CSRF token', code: 'CSRF_FAILED' });
    const user = await db.user.update({ where: { id: session.user.id }, data: { name: String(req.body.name).trim() } });
    return { user: publicUser(user) };
  });

  app.get('/api/v1/auth/me', async (req, reply) => {
    const session = await getSession(req);
    if (!session) return reply.code(401).send({ error: 'Not signed in', code: 'UNAUTHENTICATED' });
    return { user: publicUser(session.user) };
  });
}
