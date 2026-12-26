import test from 'node:test';
import assert from 'node:assert';
import { filterUrls, DISCOVERY_TERMS } from '../services/discovery/index.js';

test('DISCOVERY_TERMS is a non-empty array', () => {
  assert.ok(Array.isArray(DISCOVERY_TERMS));
  assert.ok(DISCOVERY_TERMS.length > 0);
});

test('filterUrls de-duplicates and normalizes', () => {
  const normalize = u => u.toLowerCase().replace(/\/$/, '');
  const urls = filterUrls(['https://Example.com/', 'https://example.com', 'https://other.com/page'], normalize);
  assert.deepEqual(urls, ['https://example.com', 'https://other.com/page']);
});

test('filterUrls skips empty and invalid URLs', () => {
  const urls = filterUrls(['', null, 'https://a.com/1']);
  assert.deepEqual(urls, ['https://a.com/1']);
});
