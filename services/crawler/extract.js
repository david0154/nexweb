import * as cheerio from 'cheerio';
import {
  normalize, sha, simhashHex, qualityScore, spamScore, detectLanguage, isAdult, tokenize,
} from '../../packages/shared/index.js';

function classifyPage({ url, title, description, headings, text, imageCount = 0 }) {
  const value = `${url} ${title} ${description} ${headings.join(' ')} ${text}`.toLowerCase();
  const categories = [];
  if (/\b(news|breaking|politics|election|headline|journal)\b/.test(value)) categories.push('news');
  if (/\b(video|watch|youtube|stream|movie|film)\b/.test(value)) categories.push('videos');
  if (/\b(map|maps|directions|location|places|near me)\b/.test(value)) categories.push('maps');
  if (/\b(shop|shopping|buy|price|product|cart|store|deal)\b/.test(value)) categories.push('shopping');
  if (/\b(book|books|isbn|author|novel|library)\b/.test(value)) categories.push('books');
  if (imageCount >= 3 || /\b(image|images|photo|photography|gallery)\b/.test(value)) categories.push('images');
  return categories.length ? categories : ['all'];
}

// Pure HTML extraction. Kept separate from the worker so it can be unit tested.
export function extractPage(html, url) {
  const $ = cheerio.load(html || '');
  const metaRobots = ($('meta[name="robots"]').attr('content') || '').toLowerCase();
  const title = $('title').first().text().replace(/\s+/g, ' ').trim().slice(0, 500);
  const description = ($('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || '')
    .replace(/\s+/g, ' ').trim().slice(0, 500);
  const headings = $('h1,h2,h3').map((_, e) => $(e).text().replace(/\s+/g, ' ').trim()).get().filter(Boolean);

  let lastModified = null;
  const lm = $('meta[property="article:modified_time"]').attr('content') || $('meta[name="last-modified"]').attr('content') || $('time[datetime]').first().attr('datetime');
  if (lm) {
    const d = new Date(lm);
    if (!Number.isNaN(d.getTime())) lastModified = d.toISOString();
  }

  const links = [];
  const seen = new Set();
  for (const el of $('a[href]').toArray()) {
    const abs = normalize($(el).attr('href'), url);
    if (!abs || seen.has(abs)) continue;
    seen.add(abs);
    const rel = ($(el).attr('rel') || '').toLowerCase();
    links.push({
      url: abs,
      anchor: $(el).text().replace(/\s+/g, ' ').trim().slice(0, 200),
      nofollow: /nofollow|ugc|sponsored/.test(rel),
    });
    if (links.length >= 500) break;
  }

  $('script,style,noscript,svg,template,nav,footer,header,aside,form').remove();
  const text = ($('body').text() || '').replace(/\s+/g, ' ').trim().slice(0, 100_000);
  const wordCount = tokenize(text).length;
  const language = detectLanguage(text, $('html').attr('lang') || $('html').attr('xml:lang') || '');
  const canonicalRaw = $('link[rel="canonical"]').attr('href');
  const canonical = canonicalRaw ? normalize(canonicalRaw, url) : null;
  const metaVerification = $('meta[name="nexweb-site-verification"]').attr('content') || '';
  const imageCount = $('img[src], picture source[srcset], meta[property="og:image"]').length;
  const quality = qualityScore({ title, description, text, headings: headings.join(' '), outlinkCount: links.length });
  const spam = spamScore({ title, text, outlinkCount: links.length });

  return {
    title,
    description,
    headings: headings.slice(0, 60),
    topHeadings: headings.slice(0, 5),
    text,
    wordCount,
    language,
    canonical,
    noindex: /noindex|none/.test(metaRobots),
    nofollow: /nofollow|none/.test(metaRobots),
    links,
    metaVerification,
    lastModified,
    contentHash: sha(text),
    simhash: simhashHex(text),
    quality,
    spam,
    adult: isAdult({ title, text, url }),
    category: classifyPage({ url, title, description, headings, text, imageCount }),
  };
}
