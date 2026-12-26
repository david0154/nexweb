import test from 'node:test';
import assert from 'node:assert';
import { simhashHex, hamming, simhashBands, NEAR_DUPLICATE_MAX_HAMMING } from '../packages/shared/simhash.js';

const base = 'The nexweb crawler discovers pages through links and sitemaps and stores them in its own index. '.repeat(8);

test('near-duplicate texts produce close fingerprints', () => {
  const a = simhashHex(base);
  const b = simhashHex(base + ' One extra sentence was added to this copy.');
  assert.equal(a.length, 16);
  assert.ok(hamming(a, b) <= NEAR_DUPLICATE_MAX_HAMMING, `hamming=${hamming(a, b)}`);
});

test('different texts produce distant fingerprints', () => {
  const a = simhashHex(base);
  const b = simhashHex('A recipe for chocolate cake with butter, sugar, eggs and flour. '.repeat(12));
  assert.ok(hamming(a, b) > NEAR_DUPLICATE_MAX_HAMMING, `hamming=${hamming(a, b)}`);
});

test('bands split a 64-bit fingerprint into four 16-bit parts', () => {
  const bands = simhashBands('0123456789abcdef');
  assert.deepEqual(bands, ['0123', '4567', '89ab', 'cdef']);
  assert.equal(hamming('0000000000000000', '0000000000000000'), 0);
  assert.equal(hamming('ffffffffffffffff', '0000000000000000'), 64);
});
