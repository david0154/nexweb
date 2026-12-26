import test from 'node:test';
import assert from 'node:assert';
import { rankResults, titleRelevance, contentRelevance, freshness, queryTerms } from '../services/ranking-service/index.js';

test('query terms drop stopwords but keep single-word queries', () => {
  assert.deepEqual(queryTerms('the history of search engines'), ['history', 'search', 'engines']);
  assert.deepEqual(queryTerms('the'), ['the']);
  assert.deepEqual(queryTerms(''), []);
});

test('title and content relevance count matching terms', () => {
  assert.equal(titleRelevance(['search', 'engine'], 'NexWeb search engine'), 1);
  assert.equal(titleRelevance(['search', 'engine'], 'Unrelated title'), 0);
  assert.equal(contentRelevance(['crawler'], 'A guide to the crawler', ''), 1);
});

test('freshness decays with age', () => {
  const now = Date.UTC(2026, 0, 1);
  assert.equal(freshness(new Date(now).toISOString(), now), 1);
  assert.ok(freshness(new Date(now - 365 * 86400000).toISOString(), now) < 0.5);
  assert.ok(freshness(null, now) > 0);
});

test('ranking rewards relevance, quality and links, and penalizes spam', () => {
  const now = Date.UTC(2026, 0, 1);
  const good = {
    bm25: 10, title: 'Search engine guide', description: 'Independent search engine guide', headings: 'Search engine',
    url: 'https://good.example/search-engine', domain: 'good.example', language: 'en', qualityScore: 0.9, spamScore: 0.05,
    crawledAt: new Date(now).toISOString(), signals: { incomingLinks: 50, domainIncoming: 100 },
  };
  const spam = {
    bm25: 10, title: 'Search engine guide', description: 'Search engine guide', headings: 'Search engine',
    url: 'https://spam.example/search-engine', domain: 'spam.example', language: 'en', qualityScore: 0.2, spamScore: 0.95,
    crawledAt: new Date(now).toISOString(), signals: { incomingLinks: 0, domainIncoming: 0 },
  };
  const weak = {
    bm25: 1, title: 'Something else', description: 'Nothing related', headings: '', url: 'https://weak.example/x',
    domain: 'weak.example', language: 'fr', qualityScore: 0.2, spamScore: 0.2,
    crawledAt: new Date(now - 700 * 86400000).toISOString(), signals: {},
  };
  const ranked = rankResults('search engine guide', [weak, spam, good], { lang: 'en', now });
  assert.equal(ranked[0].url, good.url);
  assert.equal(ranked[1].url, spam.url);
  assert.equal(ranked[2].url, weak.url);
  assert.ok(ranked[0].score > ranked[1].score && ranked[1].score > ranked[2].score);
  for (const r of ranked) assert.ok(r.score >= 0 && r.score <= 1, `score=${r.score}`);
  assert.equal(ranked[0].signals.languageRelevance, 1);
});

test('ranking handles empty candidate lists', () => {
  assert.deepEqual(rankResults('anything', []), []);
});
