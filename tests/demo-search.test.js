import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import process from 'node:process';

const script = `
  const { searchWeb } = await import('./services/search-service/index.js');
  const checks = [
    ['facebook.com', 'facebook.com', 'all'],
    ['youtube.com', 'youtube.com', 'all'],
    ['github.com', 'github.com', 'all'],
    ['news', 'news.example.com', 'news'],
    ['images', 'photos.example.com', 'images'],
    ['videos', 'video.example.com', 'videos'],
    ['maps', 'maps.example.com', 'maps'],
    ['shopping', 'shop.example.com', 'shopping'],
    ['books', 'books.example.com', 'books'],
  ];
  const out = [];
  for (const [query, expectedUrl, category] of checks) {
    const data = await searchWeb({ q: query, category, safe: 'off' });
    out.push({ query, expectedUrl, category, total: data.total, urls: data.results.map(r => r.url) });
  }
  console.log(JSON.stringify(out));
`;

function runDemoSearch() {
  const raw = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: process.cwd(),
    env: { ...process.env, DEMO_MODE: 'true' },
    encoding: 'utf8',
  });
  return JSON.parse(raw.trim().split('\n').at(-1));
}

test('demo search returns indexed website results and category results', () => {
  const results = runDemoSearch();
  assert.equal(results.length, 9);
  for (const result of results) {
    assert.ok(result.total > 0, `${result.query} should return a result`);
    assert.ok(result.urls.some(url => url.includes(result.expectedUrl)), `${result.query} should match ${result.expectedUrl}`);
  }
});

test('demo search matches each requested category', () => {
  const results = runDemoSearch();
  const categories = new Set(results.slice(3).map(result => result.category));
  assert.deepEqual([...categories].sort(), ['books', 'images', 'maps', 'news', 'shopping', 'videos']);
  for (const result of results.slice(3)) assert.ok(result.urls.length > 0, `${result.category} should return indexed results`);
});
