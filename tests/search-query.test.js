import test from 'node:test';
import assert from 'node:assert';
import { buildSearchQuery, PAGE_SIZE } from '../services/search-service/index.js';

test('base query uses BM25 multi_match with field boosts', () => {
  const q = buildSearchQuery({ q: 'nexweb crawler' });
  const mm = q.bool.must[0].multi_match;
  assert.equal(mm.query, 'nexweb crawler');
  assert.equal(mm.type, 'best_fields');
  assert.ok(mm.fields.includes('title^4'));
  assert.ok(mm.fields.includes('text'));
  assert.equal(mm.fuzziness, undefined);
  assert.deepEqual(q.bool.filter, []);
});

test('filters add language, region, time and category', () => {
  const q = buildSearchQuery({ q: 'news', lang: 'en', region: 'in', time: 'week', category: 'news' });
  assert.deepEqual(q.bool.filter, [
    { term: { language: 'en' } },
    { term: { tld: '.in' } },
    { range: { crawledAt: { gte: 'now-7d' } } },
    { term: { category: 'news' } },
  ]);
});

test('website queries include exact domain and URL matches', () => {
  const q = buildSearchQuery({ q: 'facebook.com' });
  assert.ok(q.bool.should.some(x => x.term?.domain === 'facebook.com'));
  assert.equal(q.bool.minimum_should_match, 0);
});

test('known bare website names add non-restrictive domain boosts', () => {
  const q = buildSearchQuery({ q: 'youtube' });
  assert.ok(q.bool.should.some(x => x.term?.domain?.value === 'youtube.com' && x.term.domain.boost === 20));
  assert.equal(q.bool.minimum_should_match, 0);
});

test('unknown bare words do not get website domain boosts', () => {
  const q = buildSearchQuery({ q: 'python' });
  assert.equal((q.bool.should || []).some(x => x.term?.domain), false);
});

test('safe search filters adult documents and spam thresholds', () => {
  const moderate = buildSearchQuery({ q: 'test', safe: 'moderate' });
  assert.deepEqual(moderate.bool.must_not, [{ term: { adult: true } }, { range: { spamScore: { gte: 0.85 } } }]);
  const strict = buildSearchQuery({ q: 'test', safe: 'strict' });
  assert.deepEqual(strict.bool.must_not[1], { range: { spamScore: { gte: 0.5 } } });
  const off = buildSearchQuery({ q: 'test', safe: 'off' });
  assert.deepEqual(off.bool.must_not, []);
});

test('fuzzy fallback relaxes matching', () => {
  const q = buildSearchQuery({ q: 'serch engin', fuzzy: true });
  assert.equal(q.bool.must[0].multi_match.fuzziness, 'AUTO');
  assert.equal(q.bool.must[0].multi_match.minimum_should_match, '70%');
});

test('page size is ten', () => {
  assert.equal(PAGE_SIZE, 10);
});
