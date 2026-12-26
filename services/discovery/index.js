// DuckDuckGo-based URL discovery. Uses the DuckDuckGo Instant Answer API to
// find seed URLs for popular topics. The API returns topic answers and related
// topics, not full web results, so this is a best-effort discovery source.
// All URLs are normalized and filtered to public addresses only.

import { normalize } from '../../packages/shared/index.js';
import { duckduckgo } from '../provider-service/duckduckgo.js';

// Popular search terms used to discover seed URLs from DuckDuckGo.
export const DISCOVERY_TERMS = [
  'facebook', 'instagram', 'twitter', 'reddit', 'wikipedia', 'youtube',
  'github', 'linkedin', 'pinterest', 'tumblr', 'tiktok', 'snapchat',
  'whatsapp', 'telegram', 'discord', 'twitch', 'spotify', 'netflix',
  'amazon', 'ebay', 'walmart', 'target', 'best buy', 'apple', 'google',
  'microsoft', 'samsung', 'sony', 'nike', 'adidas', 'nasa', 'who',
  'cnn', 'bbc', 'nytimes', 'guardian', 'reuters', 'bloomberg',
  'techcrunch', 'wired', 'verge', 'ars technica', 'stackoverflow',
  'medium', 'quora', 'wordpress', 'blogger', 'tumblr', 'flickr',
  'imgur', 'giphy', 'soundcloud', 'bandcamp', 'etsy', 'shopify',
  'airbnb', 'booking', 'expedia', 'tripadvisor', 'yelp', 'zomato',
  'swiggy', 'uber', 'lyft', 'ola', 'zomato', 'flipkart', 'myntra',
  'news', 'sports', 'technology', 'science', 'health', 'education',
  'travel', 'food', 'music', 'movies', 'games', 'books', 'shopping',
];

// Normalize and filter a list of raw URLs into unique, valid, public URLs.
export function filterUrls(rawUrls, normalizeFn = normalize) {
  const seen = new Set();
  const out = [];
  for (const raw of rawUrls) {
    const url = typeof normalizeFn === 'function' ? normalizeFn(raw) : raw;
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

// Discover URLs from DuckDuckGo for a single search term.
export async function discoverFromDuckDuckGo(term, { timeoutMs = 5000 } = {}) {
  try {
    const results = await duckduckgo(term);
    const urls = (results || []).map(r => r.url).filter(Boolean);
    return filterUrls(urls);
  } catch {
    return [];
  }
}

// Discover URLs from DuckDuckGo for a list of terms.
export async function discoverAll({ terms = DISCOVERY_TERMS, maxTerms = 20, normalizeFn = normalize, fetchImpl = null } = {}) {
  const selected = terms.slice(0, maxTerms);
  const all = [];
  const seen = new Set();
  for (const term of selected) {
    let urls;
    if (fetchImpl) {
      urls = await discoverFromDuckDuckGo(term, { timeoutMs: 5000 });
    } else {
      urls = await discoverFromDuckDuckGo(term);
    }
    for (const u of urls) {
      if (seen.has(u)) continue;
      seen.add(u);
      all.push(u);
    }
  }
  return all;
}

// Enqueue discovered URLs into a queue function.
export async function ingestDiscovery({ terms = DISCOVERY_TERMS, maxTerms = 20, normalizeFn = normalize, enqueueFn = null } = {}) {
  const urls = await discoverAll({ terms, maxTerms, normalizeFn });
  let enqueued = 0;
  if (typeof enqueueFn === 'function') {
    for (const url of urls) {
      try {
        await enqueueFn(url, 'duckduckgo-discovery');
        enqueued++;
      } catch {
        // Ignore enqueue errors.
      }
    }
  }
  return { enqueued, urls };
}
