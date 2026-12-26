import test from 'node:test';
import assert from 'node:assert';
import { qualityScore, spamScore, isAdult, detectLanguage, normalizeQuery } from '../packages/shared/text.js';

test('quality score grows with useful content', () => {
  const thin = qualityScore({ title: 'Hi', description: '', text: 'short', headings: '', outlinkCount: 20 });
  const rich = qualityScore({
    title: 'A complete guide to independent web search',
    description: 'Learn how a web crawler discovers, fetches, extracts, indexes and ranks public web pages in detail.',
    headings: 'Introduction Architecture Ranking',
    text: 'Search engines use crawlers to discover web pages. '.repeat(60),
    outlinkCount: 3,
  });
  assert.ok(thin < rich, `thin=${thin} rich=${rich}`);
  assert.ok(rich <= 1 && thin >= 0);
});

test('spam score rises for keyword stuffing and spam terms', () => {
  const clean = spamScore({ title: 'Crawler design notes', text: 'The crawler follows robots.txt, checks delays and stores pages in an index for later retrieval by users.' });
  const spam = spamScore({ title: 'BUY CHEAP CASINO BETTING VIAGRA NOW', text: 'casino '.repeat(60) + ' viagra cialis payday loan' });
  assert.ok(spam > clean, `spam=${spam} clean=${clean}`);
  assert.ok(spam > 0.3);
});

test('adult flag uses whole words and known host patterns', () => {
  assert.equal(isAdult({ title: 'Sussex county council', text: 'Local news from Sussex.' }), false);
  assert.equal(isAdult({ title: 'Adult content', text: 'This page has nsfw material.' }), true);
  assert.equal(isAdult({ url: 'https://porn-site.example/video' }), true);
});

test('language detection uses the html lang attribute and script hints', () => {
  assert.equal(detectLanguage('anything', 'fr-FR'), 'fr');
  assert.equal(detectLanguage('यह एक हिंदी पृष्ठ है', ''), 'hi');
  assert.equal(detectLanguage('This is a simple page with the and of to in that for words', ''), 'en');
});

test('query normalization trims and collapses spaces', () => {
  assert.equal(normalizeQuery('  independent   search \n engine '), 'independent search engine');
  assert.equal(normalizeQuery(null), '');
});
