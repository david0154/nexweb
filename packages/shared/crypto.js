import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Application-level encryption for secrets stored in MySQL/Postgres (for example
// external provider API keys). AES-256-GCM with a random 96-bit IV per value.
// Set ENCRYPTION_KEY to 32 random bytes as base64 (44 chars) or hex (64 chars).
// Generate one with: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
const PREFIX = 'enc:v1:';

function encryptionKey() {
  const raw = (process.env.ENCRYPTION_KEY || '').trim();
  if (!raw) return null;
  let buf;
  if (/^[0-9a-f]{64}$/i.test(raw)) buf = Buffer.from(raw, 'hex');
  else buf = Buffer.from(raw, 'base64');
  return buf.length === 32 ? buf : null;
}

export function encryptionEnabled() {
  return encryptionKey() !== null;
}

export function isEncrypted(value) {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

export function encryptSecret(plaintext) {
  const text = String(plaintext ?? '');
  const key = encryptionKey();
  if (!key || isEncrypted(text)) return text;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + [iv.toString('base64'), tag.toString('base64'), encrypted.toString('base64')].join('.');
}

export function decryptSecret(value) {
  const text = String(value ?? '');
  if (!isEncrypted(text)) return text;
  const key = encryptionKey();
  if (!key) throw new Error('ENCRYPTION_KEY is required to decrypt stored secrets');
  const parts = text.slice(PREFIX.length).split('.');
  if (parts.length !== 3) throw new Error('Stored secret has an invalid format');
  const [iv, tag, encrypted] = parts;
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64')), decipher.final()]).toString('utf8');
}

// Encrypt a JSON-able object into a single string for storage.
export function encryptJson(value) {
  return encryptSecret(JSON.stringify(value ?? {}));
}

export function decryptJson(text) {
  const raw = decryptSecret(text);
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
