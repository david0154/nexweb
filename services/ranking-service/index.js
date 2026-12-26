import { tokenize, STOPWORDS } from '../../packages/shared/index.js';

// Independent NexWeb ranking model. Lexical relevance comes from OpenSearch
// BM25; the remaining signals are computed here. No paid placements.
export const WEIGHTS = {
  lexical: 0.38,
  title: 0.15,
  content: 0.10,
  quality: 12 / 100,
  authority: 0.09,
  freshness: 0.06,
  language: 0.03,
  spam: 0.07,
};

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const round = v => Math.round(v * 10_000) / 10_000;

export function queryTerms(query) {
  const all = tokenize(query);
  if (!all.length) return [];
  const terms = [...new Set(all.filter(t => !STOPWORDS.has(t)))];
  return terms.length ? terms : [...new Set(all)];
}

export function titleRelevance(terms, title) {
  if (!terms.length || !title) return 0;
  const toks = tokenize(title);
  const set = new Set(toks);
  let hits = 0;
  for (const t of terms) {
    if (set.has(t) || (t.length >= 4 && toks.some(x => x.startsWith(t)))) hits++;
  }
  return hits / terms.length;
}

export function contentRelevance(terms, ...parts) {
  if (!terms.length) return 0;
  const text = parts.filter(Boolean).join(' ');
  if (!text) return 0;
  const toks = tokenize(text);
  const set = new Set(toks);
  let hits = 0;
  for (const t of terms) {
    if (set.has(t) || (t.length >= 4 && toks.some(x => x.startsWith(t)))) hits++;
  }
  return hits / terms.length;
}

// Exponential decay. Half life is one year.
export function freshness(timestamp, now = Date.now(), halfLifeDays = 365) {
  if (!timestamp) return 0.1;
  const t = new Date(timestamp).getTime();
  if (Number.isNaN(t)) return 0.1;
  const ageDays = Math.max(0, (now - t) / 86_400_000);
  return round(Math.exp(-ageDays / halfLifeDays));
}

// candidates: [{ bm25, title, description, headings, url, domain, language, qualityScore, spamScore,
//   crawledAt, lastModified, signals: { incomingLinks, domainIncoming, domainReputation } }]
export function rankResults(query, candidates, { lang = '', now = Date.now() } = {}) {
  if (!candidates.length) return [];
  const terms = queryTerms(query);
  const maxLexical = Math.max(1e-9, ...candidates.map(c => c.bm25 || 0));
  const maxIncoming = Math.max(1, ...candidates.map(c => c.signals?.incomingLinks || 0));
  const maxDomainIncoming = Math.max(1, ...candidates.map(c => c.signals?.domainIncoming || 0));

  const scored = candidates.map(c => {
    const incoming = c.signals?.incomingLinks || 0;
    const domainIncoming = c.signals?.domainIncoming || 0;
    const signals = {
      lexical: round(clamp((c.bm25 || 0) / maxLexical)),
      titleRelevance: round(titleRelevance(terms, c.title || '')),
      contentRelevance: round(contentRelevance(terms, c.description || '', c.headings || '', c.url || '')),
      contentQuality: round(clamp(c.qualityScore ?? 0.3)),
      incomingLinkQuality: round(
        clamp(Math.log1p(incoming) / Math.log1p(maxIncoming)) * 0.7 +
        clamp(Math.log1p(domainIncoming) / Math.log1p(maxDomainIncoming)) * 0.3
      ),
      freshness: round(freshness(c.lastModified || c.crawledAt, now)),
      languageRelevance: round(lang ? (c.language === lang ? 1 : 0) : (c.language ? 0.6 : 0.5)),
      spam: round(clamp(c.spamScore ?? 0)),
    };
    const score = round(
      WEIGHTS.lexical * signals.lexical +
      WEIGHTS.title * signals.titleRelevance +
      WEIGHTS.content * signals.contentRelevance +
      WEIGHTS.quality * signals.contentQuality +
      WEIGHTS.authority * signals.incomingLinkQuality +
      WEIGHTS.freshness * signals.freshness +
      WEIGHTS.language * signals.languageRelevance +
      WEIGHTS.spam * (1 - signals.spam)
    );
    return { ...c, score, signals };
  });

  return scored.sort((a, b) => b.score - a.score || (b.bm25 || 0) - (a.bm25 || 0));
}
