import { randomBytes, timingSafeEqual } from 'node:crypto';
import argon2 from 'argon2';
import { sha } from '../../packages/shared/index.js';

export const SESSION_COOKIE = 'nexweb_session';
export const CSRF_COOKIE = 'nexweb_csrf';
export const EMAIL_VERIFICATION_HOURS = 24;
export const PASSWORD_RESET_HOURS = 1;
const SESSION_DAYS = 7;
const ARGON_OPTIONS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 };

export function hashPassword(password) {
  return argon2.hash(password, ARGON_OPTIONS);
}

export function passwordError(password) {
  const value = String(password || '');
  if (value.length < 10) return 'Password must be at least 10 characters.';
  if (value.length > 200) return 'Password must be at most 200 characters.';
  if (!/[a-z]/.test(value)) return 'Password must contain a lowercase letter.';
  if (!/[A-Z]/.test(value)) return 'Password must contain an uppercase letter.';
  if (!/[0-9]/.test(value)) return 'Password must contain a number.';
  if (!/[^A-Za-z0-9]/.test(value)) return 'Password must contain a symbol.';
  return null;
}

export function newToken() {
  const raw = randomBytes(32).toString('base64url');
  return { raw, hash: sha(raw) };
}

export async function verifyPassword(hash, password) {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export function publicUser(user) {
  const result = { id: user.id, email: user.email, name: user.name, role: user.role };
  if (Object.prototype.hasOwnProperty.call(user, 'emailVerifiedAt')) result.emailVerified = !!user.emailVerifiedAt;
  return result;
}

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
};

export function validApiKey(req) {
  const key = process.env.ADMIN_API_KEY || '';
  const given = String(req.headers['x-api-key'] || '');
  return key.length >= 24 && given.length > 0 && safeEqual(sha(key), sha(given));
}

export async function createSession(db, req, reply, user) {
  const token = randomBytes(32).toString('base64url');
  const csrfToken = randomBytes(24).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.userSession.create({
    data: {
      id: sha(token),
      userId: user.id,
      csrfToken,
      expiresAt,
      ip: String(req.ip || '').slice(0, 64),
      userAgent: String(req.headers['user-agent'] || '').slice(0, 255),
    },
  });
  const common = { sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', path: '/', maxAge: SESSION_DAYS * 86_400 };
  reply.setCookie(SESSION_COOKIE, token, { ...common, httpOnly: true });
  reply.setCookie(CSRF_COOKIE, csrfToken, { ...common, httpOnly: false });
  db.userSession.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => {});
  return { csrfToken, expiresAt };
}

export function clearSessionCookies(reply) {
  const common = { path: '/' };
  reply.clearCookie(SESSION_COOKIE, common);
  reply.clearCookie(CSRF_COOKIE, common);
}

export async function getSession(req) {
  if (req.session !== undefined) return req.session;
  const token = req.cookies?.[SESSION_COOKIE];
  let session = null;
  if (token) {
    try {
          const row = await req.server.db.userSession.findUnique({ where: { id: sha(token) }, include: { user: true } });
      if (row && row.expiresAt > new Date() && row.user.status === 'active') session = row;
    } catch {}
  }
  req.session = session;
  return session;
}

export function csrfOk(req, session) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  return safeEqual(req.headers['x-csrf-token'], session.csrfToken);
}

// PreHandler: any signed-in user. Mutations need the CSRF header.
export async function requireUser(req, reply) {
  const session = await getSession(req);
  if (!session) return reply.code(401).send({ error: 'Sign in required', code: 'UNAUTHENTICATED' });
  if (!session.user.emailVerifiedAt) return reply.code(403).send({ error: 'Verify your email before using the Webmaster Portal', code: 'EMAIL_NOT_VERIFIED' });
  if (!csrfOk(req, session)) return reply.code(403).send({ error: 'Invalid CSRF token', code: 'CSRF_FAILED' });
}

// PreHandler: admin API key or signed-in admin user.
export async function requireAdmin(req, reply) {
  if (validApiKey(req)) {
    req.actor = { type: 'api_key', id: 'admin' };
    return;
  }
  const session = await getSession(req);
  if (!session) return reply.code(401).send({ error: 'Admin authentication required', code: 'UNAUTHENTICATED' });
  if (session.user.role !== 'admin') return reply.code(403).send({ error: 'Admin role required', code: 'FORBIDDEN' });
  if (!csrfOk(req, session)) return reply.code(403).send({ error: 'Invalid CSRF token', code: 'CSRF_FAILED' });
  req.actor = { type: 'user', id: session.user.id, userId: session.user.id };
}

// Create the first admin account from ADMIN_EMAIL and ADMIN_PASSWORD when none exists.
export async function ensureAdminSeed(db, log = console) {
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || password.length < 10) return;
  try {
    const anyAdmin = await db.user.findFirst({ where: { role: 'admin' } });
    if (anyAdmin) return;
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) return;
    await db.user.create({
      data: { email, name: 'Administrator', passwordHash: await hashPassword(password), role: 'admin', emailVerifiedAt: new Date() },
    });
    log.info?.('Created bootstrap admin account for ' + email);
  } catch (e) {
    log.error?.('Admin bootstrap failed: ' + e.message);
  }
}
