import { Client } from '@opensearch-project/opensearch';
import { createDemoClient } from './demo-search.js';

// DEMO_MODE=true swaps OpenSearch for a small in-memory index (local testing
// only, see scripts/demo.mjs). Production always uses the real client.
export const DEMO = process.env.DEMO_MODE === 'true';
export const os = DEMO
  ? createDemoClient()
  : new Client({
      node: process.env.OPENSEARCH_URL || 'http://localhost:9200',
      requestTimeout: 15_000,
    });

// Logical index names. Each is an alias that points to a versioned index
// (for example nexweb-documents-v1) so new mappings can be rolled out safely.
export const NAMES = {
  documents: 'nexweb-documents',
  domains: 'nexweb-domains',
  links: 'nexweb-links',
  crawlHistory: 'nexweb-crawl-history',
  suggestions: 'nexweb-suggestions',
  analytics: 'nexweb-analytics',
};

export const INDEX = NAMES.documents;
export const INDEX_VERSION = 'v1';

const localized = { type: 'text', fields: { en: { type: 'text', analyzer: 'english' } } };
const key = { type: 'keyword' };
const text = { type: 'text' };

export const MAPPINGS = {
  documents: {
    dynamic: false,
    properties: {
      url: key,
      originalUrl: key,
      canonicalUrl: key,
      domain: key,
      tld: key,
      title: localized,
      description: localized,
      headings: localized,
      text: localized,
      language: key,
      category: key,
      contentHash: key,
      simhash: key,
      httpStatus: { type: 'integer' },
      depth: { type: 'integer' },
      outlinkCount: { type: 'integer' },
      qualityScore: { type: 'float' },
      spamScore: { type: 'float' },
      adult: { type: 'boolean' },
      crawlSource: key,
      firstDiscoveredAt: { type: 'date' },
      crawledAt: { type: 'date' },
      lastModified: { type: 'date' },
      indexedAt: { type: 'date' },
    },
  },
  domains: {
    dynamic: false,
    properties: {
      domain: key,
      siteUrl: key,
      pageCount: { type: 'integer' },
      indexedCount: { type: 'integer' },
      incomingLinks: { type: 'long' },
      outlinks: { type: 'long' },
      sumQuality: { type: 'float' },
      reputation: { type: 'float' },
      updatedAt: { type: 'date' },
    },
  },
  links: {
    dynamic: false,
    properties: {
      sourceUrl: key,
      sourceDomain: key,
      targetUrl: key,
      targetDomain: key,
      anchor: text,
      nofollow: { type: 'boolean' },
      firstSeen: { type: 'date' },
      lastSeen: { type: 'date' },
    },
  },
  crawlHistory: {
    dynamic: false,
    properties: {
      url: key,
      urlHash: key,
      domain: key,
      status: key,
      httpStatus: { type: 'integer' },
      durationMs: { type: 'long' },
      bytes: { type: 'long' },
      error: text,
      crawledAt: { type: 'date' },
    },
  },
  suggestions: {
    dynamic: false,
    properties: {
      text: text,
      type: key,
      weight: { type: 'integer' },
      updatedAt: { type: 'date' },
      suggest: {
        type: 'completion',
        analyzer: 'simple',
        search_analyzer: 'simple',
        max_input_length: 100,
      },
    },
  },
  analytics: {
    dynamic: false,
    properties: {
      query: key,
      normalized: key,
      resultCount: { type: 'integer' },
      externalCount: { type: 'integer' },
      page: { type: 'integer' },
      lang: key,
      tookMs: { type: 'integer' },
      domains: key,
      createdAt: { type: 'date' },
    },
  },
};

export function indexName(logical, version = INDEX_VERSION) {
  return `${NAMES[logical]}-${version}`;
}

export async function ensureIndexes(version = INDEX_VERSION) {
  for (const logical of Object.keys(NAMES)) {
    const index = indexName(logical, version);
    try {
      if ((await os.indices.exists({ index })).body) {
        if (logical === 'documents') {
          await os.indices.putMapping({ index, body: { properties: { category: key } } }).catch(() => {});
        }
        continue;
      }
    } catch (e) {
      const status = e?.meta?.statusCode;
      if (status !== 404 && status !== '404') throw e;
    }
    try {
      await os.indices.create({
        index,
        body: {
          settings: { number_of_shards: +(process.env.OS_SHARDS || 1), number_of_replicas: +(process.env.OS_REPLICAS || 0) },
          mappings: MAPPINGS[logical],
          aliases: { [NAMES[logical]]: {} },
        },
      });
    } catch (e) {
      const type = e?.meta?.body?.error?.type;
      if (!String(e.message || e).includes('resource_already_exists') && type !== 'resource_already_exists_exception' && type !== 'alias_exists_exception') throw e;
    }
  }
}

// Backwards compatible alias used by older code paths.
export const ensureIndex = ensureIndexes;
