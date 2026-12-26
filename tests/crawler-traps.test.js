import test from 'node:test';
import assert from 'node:assert';
import { isCrawlerTrap, isBlockedPath } from '../services/crawler/traps.js';

test('detects calendar traps', () => {
  assert.equal(isCrawlerTrap('https://example.com/2024/01/15/article').trap, true);
  assert.equal(isCrawlerTrap('https://example.com/calendar/2024').trap, true);
});

test('detects session ID traps', () => {
  assert.equal(isCrawlerTrap('https://example.com/page;jsessionid=ABC123').trap, true);
  assert.equal(isCrawlerTrap('https://example.com/page?PHPSESSID=abc123').trap, true);
});

test('detects deep pagination traps', () => {
  assert.equal(isCrawlerTrap('https://example.com/list?page=9999').trap, true);
});

test('detects too long URLs', () => {
  const long = 'https://example.com/' + 'a'.repeat(2000);
  assert.equal(isCrawlerTrap(long).trap, true);
});

test('detects too many query params', () => {
  const url = 'https://example.com/page?' + Array.from({ length: 15 }, (_, i) => `p${i}=v${i}`).join('&');
  assert.equal(isCrawlerTrap(url).trap, true);
});

test('allows normal URLs', () => {
  assert.equal(isCrawlerTrap('https://example.com/about').trap, false);
  assert.equal(isCrawlerTrap('https://example.com/blog/post-1').trap, false);
  assert.equal(isCrawlerTrap('https://example.com/search?q=test&page=2').trap, false);
});

test('isBlockedPath detects admin paths', () => {
  assert.equal(isBlockedPath('/wp-admin/'), true);
  assert.equal(isBlockedPath('/login'), true);
  assert.equal(isBlockedPath('/api/v1/search'), true);
  assert.equal(isBlockedPath('/about'), false);
  assert.equal(isBlockedPath('/blog/post'), false);
});
