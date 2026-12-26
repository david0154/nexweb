import test from 'node:test';
import assert from 'node:assert';
import { extractPage } from '../services/crawler/extract.js';

const HTML = `<!doctype html><html lang="en"><head>
  <title>NexWeb Crawler Guide</title>
  <meta name="description" content="A practical guide to building a polite independent web crawler with robots.txt support and sitemap discovery.">
  <link rel="canonical" href="https://example.com/guide">
  <meta name="nexweb-site-verification" content="token123">
</head><body>
  <nav><a href="/nav">Navigation noise</a></nav>
  <h1>Crawler Guide</h1>
  <h2>Robots and sitemaps</h2>
  <p>${'A web crawler must respect robots.txt and crawl delays before it fetches any page. '.repeat(12)}</p>
  <a href="/next?utm_source=test">Next page</a>
  <a href="https://other.example/page" rel="nofollow">External</a>
  <a href="mailto:test@example.com">Mail</a>
  <script>console.log('not text')</script>
</body></html>`;

test('extracts title, description, headings, text and metadata', () => {
  const p = extractPage(HTML, 'https://example.com/guide');
  assert.equal(p.title, 'NexWeb Crawler Guide');
  assert.match(p.description, /polite independent web crawler/);
  assert.deepEqual(p.headings.slice(0, 2), ['Crawler Guide', 'Robots and sitemaps']);
  assert.match(p.text, /respect robots\.txt/);
  assert.doesNotMatch(p.text, /not text/);
  assert.equal(p.language, 'en');
  assert.equal(p.canonical, 'https://example.com/guide');
  assert.equal(p.metaVerification, 'token123');
  assert.equal(p.noindex, false);
  assert.ok(Array.isArray(p.category));
  assert.ok(p.category.includes('all'));
  assert.ok(p.quality > 0.3 && p.quality <= 1);
  assert.ok(p.spam >= 0 && p.spam <= 1);
  assert.match(p.contentHash, /^[a-f0-9]{64}$/);
  assert.match(p.simhash, /^[a-f0-9]{16}$/);
});

test('extracts normalized links and marks nofollow', () => {
  const p = extractPage(HTML, 'https://example.com/guide');
  const urls = p.links.map(l => l.url);
  assert.ok(urls.includes('https://example.com/next'), 'tracking parameters removed');
  assert.ok(!urls.some(u => u.startsWith('mailto:')));
  assert.equal(p.links.find(l => l.url === 'https://other.example/page').nofollow, true);
  assert.equal(p.links.find(l => l.url === 'https://example.com/next').nofollow, false);
});

test('detects noindex, canonical to another page and adult content flags', () => {
  const p = extractPage('<html><head><title>Thin</title><meta name="robots" content="noindex, nofollow"><link rel="canonical" href="https://example.com/other"></head><body>Buy casino casino casino viagra</body></html>', 'https://example.com/thin');
  assert.equal(p.noindex, true);
  assert.equal(p.nofollow, true);
  assert.equal(p.canonical, 'https://example.com/other');
  assert.ok(p.spam > 0.2);
});
