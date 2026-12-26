import test from 'node:test';
import assert from 'node:assert';
import { randomBytes } from 'node:crypto';
import { encryptSecret, decryptSecret, encryptJson, decryptJson, isEncrypted, encryptionEnabled } from '../packages/shared/crypto.js';

const KEY = randomBytes(32).toString('base64');

test('secrets round-trip with AES-256-GCM and are unreadable in storage', () => {
  const prev = process.env.ENCRYPTION_KEY;
  process.env.ENCRYPTION_KEY = KEY;
  try {
    assert.equal(encryptionEnabled(), true);
    const plain = 'ddg-api-key-super-secret';
    const enc = encryptSecret(plain);
    assert.ok(isEncrypted(enc));
    assert.equal(enc.includes(plain), false);
    assert.equal(decryptSecret(enc), plain);
    const enc2 = encryptSecret(plain);
    assert.notEqual(enc, enc2, 'random IV per value');
    assert.equal(encryptSecret(enc), enc, 'already encrypted values are not encrypted twice');

    const json = encryptJson({ apiKey: 'abc', limit: 5 });
    assert.ok(isEncrypted(json));
    assert.deepEqual(decryptJson(json), { apiKey: 'abc', limit: 5 });

    // Tampering is detected by the GCM tag.
    const tampered = enc.slice(0, -4) + (enc.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    assert.throws(() => decryptSecret(tampered));
  } finally {
    if (prev === undefined) delete process.env.ENCRYPTION_KEY; else process.env.ENCRYPTION_KEY = prev;
  }
});

test('a different key cannot decrypt and plaintext passes through when no key is set', () => {
  const prev = process.env.ENCRYPTION_KEY;
  process.env.ENCRYPTION_KEY = KEY;
  const enc = encryptSecret('secret');
  process.env.ENCRYPTION_KEY = randomBytes(32).toString('base64');
  assert.throws(() => decryptSecret(enc));
  delete process.env.ENCRYPTION_KEY;
  assert.equal(encryptionEnabled(), false);
  assert.equal(encryptSecret('plain'), 'plain');
  assert.equal(decryptSecret('plain'), 'plain');
  assert.throws(() => decryptSecret(enc), /ENCRYPTION_KEY/);
  if (prev !== undefined) process.env.ENCRYPTION_KEY = prev;
});
