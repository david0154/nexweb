import test from 'node:test';
import assert from 'node:assert';
import { normalize, sha, toDomain } from '../packages/shared/url.js';

test('normalize removes tracking params', () => {
  const url = normalize('https://example.com/page?utm_source=test&foo=bar');
  assert.equal(url, 'https://example.com/page?foo=bar');
});

test('normalize removes trailing slash', () => {
  const url = normalize('https://example.com/path/');
  assert.equal(url, 'https://example.com/path');
});

test('normalize lowercases hostname', () => {
  const url = normalize('https://EXAMPLE.COM/Page');
  assert.equal(url, 'https://example.com/Page');
});

test('normalize rejects non-http schemes', () => {
  assert.equal(normalize('ftp://example.com/file'), null);
  assert.equal(normalize('javascript:alert(1)'), null);
});

test('normalize rejects ports and credentials', () => {
  assert.equal(normalize('https://example.com:8080/page'), null);
  assert.equal(normalize('https://user:pass@example.com/page'), null);
});

test('toDomain extracts hostname', () => {
  assert.equal(toDomain('https://www.example.com/path'), 'www.example.com');
  assert.equal(toDomain('example.com'), 'example.com');
});

test('sha is deterministic', () => {
  assert.equal(sha('test'), sha('test'));
  assert.notEqual(sha('test'), sha('other'));
});
