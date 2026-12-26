import { createHash } from 'node:crypto';

const MASK = (1n << 64n) - 1n;

export function tokenize(text) {
  return String(text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
}

// 64-bit SimHash over overlapping token shingles. Near-duplicate pages get
// fingerprints that differ in only a few bits.
export function simhashTokens(tokens, shingleSize = 3) {
  if (!tokens.length) return '0'.repeat(16);
  const shingles = [];
  if (tokens.length < shingleSize) shingles.push(tokens.join(' '));
  else for (let i = 0; i + shingleSize <= tokens.length && i < 2000; i++) shingles.push(tokens.slice(i, i + shingleSize).join(' '));
  const vector = new Array(64).fill(0);
  for (const s of shingles) {
    const h = createHash('sha256').update(s).digest();
    for (let i = 0; i < 64; i++) {
      const bit = (h[i >> 3] >> (7 - (i & 7))) & 1;
      vector[i] += bit ? 1 : -1;
    }
  }
  let out = 0n;
  for (let i = 0; i < 64; i++) if (vector[i] > 0) out |= 1n << BigInt(63 - i);
  return (out & MASK).toString(16).padStart(16, '0');
}

export function simhashHex(text) {
  return simhashTokens(tokenize(text));
}

export function hamming(a, b) {
  try {
    let x = BigInt('0x' + a) ^ BigInt('0x' + b);
    let n = 0;
    while (x) {
      x &= x - 1n;
      n++;
    }
    return n;
  } catch {
    return 64;
  }
}

// Four 16-bit bands used as a cheap candidate index for near-duplicate lookup.
export function simhashBands(hex) {
  const h = String(hex || '').padStart(16, '0').slice(0, 16);
  return [h.slice(0, 4), h.slice(4, 8), h.slice(8, 12), h.slice(12, 16)];
}

export const NEAR_DUPLICATE_MAX_HAMMING = 6;
