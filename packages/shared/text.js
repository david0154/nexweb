import { tokenize } from './simhash.js';

export { tokenize };

export const STOPWORDS = new Set(
  'a an and are as at be been but by can could did do does for from had has have he her his how i if in into is it its may me more most my no not of on one only or other our out over said she so some such than that the their them then there these they this those to too two up us was we were what when where which who will with would you your'.split(' ')
);

const LANG_HINTS = {
  en: ['the', 'and', 'of', 'to', 'in', 'is', 'that', 'for', 'with'],
  es: ['el', 'la', 'de', 'que', 'y', 'en', 'los', 'las', 'por', 'una'],
  fr: ['le', 'la', 'les', 'de', 'des', 'et', 'en', 'un', 'une', 'pour', 'que'],
  de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'mit', 'ein', 'eine', 'für'],
  pt: ['os', 'as', 'de', 'em', 'um', 'que', 'para', 'com', 'não', 'uma'],
  it: ['il', 'di', 'che', 'la', 'per', 'un', 'una', 'con', 'non', 'sono'],
};

export function normalizeQuery(q) {
  return String(q || '').replace(/\s+/g, ' ').trim().slice(0, 200);
}

// Guess a two letter language code from the HTML lang attribute or simple word hints.
export function detectLanguage(text, htmlLang = '') {
  const lang = String(htmlLang || '').trim().toLowerCase().slice(0, 2);
  if (/^[a-z]{2}$/.test(lang)) return lang;
  const sample = String(text || '').slice(0, 4000);
  if (/[\u0900-\u097F]/.test(sample)) return 'hi';
  if (/[\u0600-\u06FF]/.test(sample)) return 'ar';
  if (/[\u4e00-\u9fff]/.test(sample)) return 'zh';
  if (/[\u0400-\u04FF]/.test(sample)) return 'ru';
  if (/[\u3040-\u30ff]/.test(sample)) return 'ja';
  const tokens = tokenize(sample).slice(0, 200);
  if (!tokens.length) return '';
  const counts = {};
  for (const [code, words] of Object.entries(LANG_HINTS)) {
    const set = new Set(words);
    counts[code] = tokens.filter(t => set.has(t)).length;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best[1] >= 3 ? best[0] : 'en';
}

// Heuristic content quality score between 0 and 1. Used as a ranking signal.
export function qualityScore({ title = '', description = '', text = '', headings = '', outlinkCount = 0 } = {}) {
  const words = tokenize(text);
  const wordCount = words.length;
  let score = 0;
  score += Math.min(1, Math.log10(1 + wordCount) / 3.2) * 0.35; // ~1600+ words saturates
  score += title.trim().length >= 10 && title.trim().length <= 120 ? 0.12 : 0.04;
  score += description.trim().length >= 50 && description.trim().length <= 320 ? 0.12 : description.trim().length > 0 ? 0.06 : 0;
  score += headings.trim().length > 0 ? 0.1 : 0;
  const linkDensity = wordCount ? Math.min(1, outlinkCount / Math.max(20, wordCount)) : 0;
  score += (1 - linkDensity) * 0.16;
  score += (new Set(words.slice(0, 500)).size / Math.max(1, words.slice(0, 500).length)) * 0.15; // repeated words lower score
  return Math.round(Math.max(0, Math.min(1, score)) * 1000) / 1000;
}

const SPAM_TERMS = /\b(casino|betting|viagra|cialis|payday loan|crypto airdrop|free download crack|replica watch|buy followers)\b/gi;
const ADULT_TERMS = new Set(['porn', 'porno', 'xxx', 'nude', 'nudes', 'nsfw', 'escort', 'escorts', 'hentai', 'milf', 'camgirl']);

// Heuristic spam score between 0 and 1.
export function spamScore({ title = '', text = '', outlinkCount = 0 } = {}) {
  const words = tokenize(title + ' ' + text.slice(0, 5000));
  if (!words.length) return 0.2;
  const counts = new Map();
  for (const w of words.slice(0, 1500)) counts.set(w, (counts.get(w) || 0) + 1);
  const top = Math.max(...counts.values());
  const repetition = top / Math.min(words.length, 1500);
  let score = 0;
  if (repetition > 0.08) score += Math.min(0.5, (repetition - 0.08) * 4);
  const spamHits = (title + ' ' + text.slice(0, 5000)).match(SPAM_TERMS)?.length || 0;
  score += Math.min(0.4, spamHits * 0.15);
  const t = title.trim();
  if (t.length > 20 && t === t.toUpperCase() && /[A-Z]/.test(t)) score += 0.15;
  if (outlinkCount > 150 && words.length < 300) score += 0.2;
  return Math.round(Math.max(0, Math.min(1, score)) * 1000) / 1000;
}

export function isAdult({ title = '', text = '', url = '' } = {}) {
  const tokens = new Set(tokenize(title + ' ' + text.slice(0, 2000)));
  for (const t of ADULT_TERMS) if (tokens.has(t)) return true;
  try {
    const host = new URL(url).hostname;
    if (/(^|\.)(porn|xxx|sex|adult|hentai)[a-z0-9-]*\./.test(host)) return true;
  } catch {}
  return false;
}
