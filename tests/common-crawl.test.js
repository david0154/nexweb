import test from 'node:test';
import assert from 'node:assert';
import {
  parseCollinfo,
  parseCdxLines,
  buildCdxUrl,
  extractUrls,
  patternsFromDomains,
} from '../services/common-crawl/index.js';

test('parseCollinfo returns the first index id', () => {
  const text = JSON.stringify([{ id: 'CC-MAIN-2026-51', name: 'Dec' }, { id: 'CC-MAIN-2026-47' }]);
  assert.equal(parseCollinfo(text), 'CC-MAIN-2026-51');
});

test('parseCollinfo returns null on bad input', () => {
  assert.equal(parseCollinfo('not json'), null);
  assert.equal(parseCollinfo('[]'), null);
  assert.equal(parseCollinfo(''), null);
});

test('parseCdxLines parses NDJSON', () => {
  const text = '{"url":"https://a.com/1","status":"200","mime":"text/html"}\n{"url":"https://b.com/2","status":"404"}\nnot json\n';
  const rows = parseCdxLines(text);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].url, 'https://a.com/1');
});

test('buildCdxUrl builds a valid CDX query URL', () => {
  const url = buildCdxUrl('CC-MAIN-2026-51', 'github.com/*', { limit: 10 });
  assert.match(url, /CC-MAIN-2026-51\/index/);
  assert.match(url, /url=github\.com(%2F|\/)\*/);
  assert.match(url, /limit=10/);
  assert.match(url, /output=json/);
});

test('extractUrls filters by status and mime and de-duplicates', () => {
  const records = [
    { url: 'https://a.com/1', status: '200', mime: 'text/html' },
    { url: 'https://a.com/1', status: '200', mime: 'text/html' },
    { url: 'https://b.com/2', status: '404', mime: 'text/html' },
    { url: 'https://c.com/3', status: '200', mime: 'image/png' },
    { url: 'https://d.com/4', status: '200', mime: 'text/html' },
  ];
  const urls = extractUrls(records);
  assert.deepEqual(urls, ['https://a.com/1', 'https://d.com/4']);
});

test('extractUrls uses normalize function when provided', () => {
  const records = [{ url: 'https://a.com/1?utm_source=x', status: '200', mime: 'text/html' }];
  const normalize = u => u.split('?')[0];
  const urls = extractUrls(records, normalize);
  assert.deepEqual(urls, ['https://a.com/1']);
});

test('patternsFromDomains builds CDX patterns', () => {
  const pats = patternsFromDomains(['github.com', 'https://nexuzy.in/']);
  assert.ok(pats.includes('github.com/*'));
  assert.ok(pats.includes('*.github.com/*'));
  assert.ok(pats.includes('nexuzy.in/*'));
  assert.ok(pats.includes('*.nexuzy.in/*'));
});
