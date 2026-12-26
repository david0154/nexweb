import test from 'node:test';
import assert from 'node:assert';
import { hashPassword, verifyPassword, publicUser, validApiKey } from '../services/api/auth.js';
import { sha } from '../packages/shared/index.js';

test('passwords are hashed with Argon2id and verify correctly', async () => {
  const hash = await hashPassword('correct horse battery staple');
  assert.match(hash, /^\$argon2id\$/);
  assert.notEqual(hash, 'correct horse battery staple');
  assert.equal(await verifyPassword(hash, 'correct horse battery staple'), true);
  assert.equal(await verifyPassword(hash, 'wrong password'), false);
  assert.equal(await verifyPassword('not-a-hash', 'anything'), false);
  const second = await hashPassword('correct horse battery staple');
  assert.notEqual(hash, second, 'salt makes hashes unique');
});

test('publicUser never exposes the password hash', () => {
  const u = publicUser({ id: 1, email: 'a@b.co', name: 'A', role: 'webmaster', passwordHash: '$argon2id$secret', status: 'active' });
  assert.deepEqual(u, { id: 1, email: 'a@b.co', name: 'A', role: 'webmaster' });
  assert.equal('passwordHash' in u, false);
});

test('API key check rejects missing, short and wrong keys', () => {
  const prev = process.env.ADMIN_API_KEY;
  process.env.ADMIN_API_KEY = 'a'.repeat(32);
  assert.equal(validApiKey({ headers: {} }), false);
  assert.equal(validApiKey({ headers: { 'x-api-key': 'b'.repeat(32) } }), false);
  assert.equal(validApiKey({ headers: { 'x-api-key': 'a'.repeat(32) } }), true);
  process.env.ADMIN_API_KEY = 'short';
  assert.equal(validApiKey({ headers: { 'x-api-key': 'short' } }), false);
  if (prev === undefined) delete process.env.ADMIN_API_KEY; else process.env.ADMIN_API_KEY = prev;
});

test('sha is stable', () => {
  assert.equal(sha('nexweb'), sha('nexweb'));
  assert.notEqual(sha('nexweb'), sha('nexweb2'));
});
