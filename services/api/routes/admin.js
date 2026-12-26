import { requireAdmin, hashPassword } from '../auth.js';
import { auditReq } from '../audit.js';
import { crawlQueue, seedsQueue, redis } from '../queues.js';
import { PROVIDERS, defaultProviderSettings } from '../../provider-service/index.js';
import { os, NAMES, INDEX, toDomain, sha, validateSetting, encryptJson, decryptJson, encryptionEnabled } from '../../../packages/shared/index.js';

const ID_PARAM = { type: 'object', required: ['id'], properties: { id: { type: 'string', pattern: '^[0-9]{1,10}$' } } };

// Provider config (for example API keys) is encrypted at rest when ENCRYPTION_KEY is set.
function readProviderConfig(row) {
  if (!row?.config) return {};
  try {
    if (typeof row.config === 'object' && typeof row.config.enc === 'string') return decryptJson(row.config.enc);
    if (typeof row.config === 'object') return row.config;
  } catch {}
  return {};
}
function writeProviderConfig(config) {
  return encryptionEnabled() ? { enc: encryptJson(config) } : config;
}

async function pingRedis() {
  try {
    const started = Date.now();
    const pong = await Promise.race([redis.ping(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 2000))]);
    return { status: pong === 'PONG' ? 'ok' : 'degraded', latencyMs: Date.now() - started };
  } catch (e) {
    return { status: 'down', error: e.message };
  }
}

export default async function adminRoutes(app) {
  const db = app.db;
  const guard = { preHandler: requireAdmin };

  app.get('/api/v1/admin/dashboard', guard, async () => {
    const [urlTotal, crawledPages, statusGroups, users, blocked, pendingRemovals, queue, osCount, searchTotal, search24, ext24, quality, workers, paused] = await Promise.all([
      db.discoveredUrl.count(),
      db.discoveredUrl.count({ where: { crawledAt: { not: null } } }),
      db.discoveredUrl.groupBy({ by: ['status'], _count: { _all: true } }),
      db.user.count(),
      db.blockedDomain.count(),
      db.removalRequest.count({ where: { status: 'pending' } }),
      crawlQueue.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed'),
      os.count({ index: INDEX }).then(r => r.body.count).catch(() => null),
      db.searchQuery.count(),
      db.searchQuery.count({ where: { createdAt: { gte: new Date(Date.now() - 86_400_000) } } }),
      db.searchQuery.aggregate({ where: { createdAt: { gte: new Date(Date.now() - 86_400_000) } }, _sum: { externalCount: true } }),
      os.search({
        index: INDEX, size: 0,
        body: { aggs: { avgQuality: { avg: { field: 'qualityScore' } }, avgSpam: { avg: { field: 'spamScore' } }, highSpam: { filter: { range: { spamScore: { gte: 0.85 } } } }, languages: { terms: { field: 'language', size: 8 } } } },
      }).then(r => r.body.aggregations).catch(() => null),
      crawlQueue.getWorkers().then(w => w.length).catch(() => 0),
      crawlQueue.isPaused(),
    ]);
    return {
      totals: {
        discoveredUrls: urlTotal,
        crawledPages,
        indexedDocuments: osCount,
        users,
        blockedDomains: blocked,
        pendingRemovalRequests: pendingRemovals,
      },
      pagesByStatus: Object.fromEntries(statusGroups.map(g => [g.status, g._count._all])),
      crawler: { paused, activeWorkers: workers, queue },
      search: {
        totalRequests: searchTotal,
        requestsLast24h: search24,
        externalResultsLast24h: ext24._sum.externalCount || 0,
      },
      quality: quality ? {
        avgQualityScore: quality.avgQuality?.value ?? null,
        avgSpamScore: quality.avgSpam?.value ?? null,
        highSpamDocuments: quality.highSpam?.doc_count ?? null,
        topLanguages: (quality.languages?.buckets || []).map(b => ({ language: b.key || 'unknown', count: b.doc_count })),
      } : null,
    };
  });

  app.get('/api/v1/admin/system-health', guard, async () => {
    const [osRes, redisRes, mysqlRes, queue, seeds] = await Promise.all([
      os.cluster.health().then(r => ({ status: r.body.status, cluster: r.body.cluster_name, nodes: r.body.number_of_nodes })).catch(e => ({ status: 'down', error: e.message })),
      pingRedis(),
      db.$queryRaw`SELECT 1 AS ok`.then(() => ({ status: 'ok' })).catch(e => ({ status: 'down', error: e.message })),
      crawlQueue.getJobCounts('waiting', 'active', 'delayed', 'failed').catch(() => null),
      seedsQueue.getJobCounts('waiting', 'active').catch(() => null),
    ]);
    const ok = redisRes.status === 'ok' && mysqlRes.status === 'ok' && osRes.status !== 'down';
    return {
      status: ok ? 'ok' : 'degraded',
      services: {
        opensearch: { status: osRes.status === 'red' || osRes.status === 'down' ? 'down' : osRes.status === 'yellow' ? 'degraded' : 'ok', ...osRes },
        mysql: mysqlRes,
        redis: redisRes,
      },
      crawler: { paused: await crawlQueue.isPaused().catch(() => null), queue, seeds },
    };
  });

  // ----- Providers -----
  app.get('/api/v1/admin/providers', guard, async () => {
    const rows = await db.providerSettings.findMany();
    const dbSettings = Object.fromEntries(rows.map(r => [r.name, r]));
    const defaults = defaultProviderSettings();
    return {
      encryptionEnabled: encryptionEnabled(),
      providers: PROVIDERS.map(p => {
        const row = dbSettings[p.name];
        return {
          name: p.name,
          label: p.label,
          kind: 'external',
          enabled: row ? row.enabled : defaults[p.name],
          envDefault: defaults[p.name],
          envFlag: p.envFlag,
          overriddenInDb: !!row,
          configKeys: Object.keys(readProviderConfig(row)),
          updatedAt: row?.updatedAt || null,
          note: p.name === 'duckduckgo' ? 'Official Instant Answer API. Results are labelled and never stored in the NexWeb index.' : null,
        };
      }),
    };
  });

  app.patch('/api/v1/admin/providers/:name', {
    ...guard,
    schema: {
      params: { type: 'object', required: ['name'], properties: { name: { type: 'string', maxLength: 40 } } },
      body: {
        type: 'object', additionalProperties: false,
        properties: {
          enabled: { type: 'boolean' },
          config: { type: 'object', additionalProperties: { type: ['string', 'number', 'boolean'] }, maxProperties: 20 },
        },
      },
    },
  }, async (req, reply) => {
    const provider = PROVIDERS.find(p => p.name === req.params.name);
    if (!provider) return reply.code(404).send({ error: 'Unknown provider', code: 'PROVIDER_NOT_FOUND' });
    const { enabled, config } = req.body || {};
    if (enabled === undefined && config === undefined) return reply.code(400).send({ error: 'Nothing to update', code: 'EMPTY_UPDATE' });
    const existing = await db.providerSettings.findUnique({ where: { name: provider.name } });
    const data = { enabled: enabled !== undefined ? enabled : (existing ? existing.enabled : defaultProviderSettings()[provider.name]) };
    if (config !== undefined) data.config = writeProviderConfig(config);
    const row = existing
      ? await db.providerSettings.update({ where: { name: provider.name }, data })
      : await db.providerSettings.create({ data: { name: provider.name, ...data } });
    app.clearProviderCache?.();
    await auditReq(db, req, 'admin.provider.update', provider.name, {
      enabled: row.enabled,
      configKeys: config !== undefined ? Object.keys(config) : undefined,
      encrypted: config !== undefined && encryptionEnabled() ? true : undefined,
    });
    return { provider: { name: row.name, enabled: row.enabled, configKeys: Object.keys(readProviderConfig(row)) } };
  });

  // ----- Search index status (documents, domains/pages, links, history, suggestions, analytics) -----
  app.get('/api/v1/admin/indexes', guard, async () => {
    const LABELS = {
      documents: 'Documents (web pages)',
      domains: 'Domains and page counts',
      links: 'Links (link graph)',
      crawlHistory: 'Crawl history',
      suggestions: 'Suggestions',
      analytics: 'Search analytics',
    };
    const indexes = [];
    for (const [key, alias] of Object.entries(NAMES)) {
      const entry = { key, label: LABELS[key] || key, alias, index: null, documents: null, status: 'unknown' };
      try {
        const { body } = await os.indices.getAlias({ name: alias });
        const names = Object.keys(body || {});
        entry.index = names[0] || null;
        entry.indexes = names;
        entry.documents = (await os.count({ index: alias })).body.count;
        entry.status = 'ok';
      } catch (e) {
        entry.status = e?.meta?.statusCode === 404 ? 'missing' : 'down';
        if (entry.status === 'down') entry.error = String(e.message || e).slice(0, 200);
      }
      indexes.push(entry);
    }
    return { indexes };
  });

  // ----- System settings -----
  app.get('/api/v1/admin/settings', guard, async () => ({ settings: await db.systemSetting.findMany({ orderBy: { key: 'asc' } }) }));

  app.patch('/api/v1/admin/settings', {
    ...guard,
    schema: {
      body: {
        type: 'object', required: ['settings'], additionalProperties: false,
        properties: {
          settings: {
            type: 'object', additionalProperties: false,
            properties: Object.fromEntries(['crawler_enabled', 'external_min_results', 'safe_search_default', 'recrawl_days'].map(k => [k, { type: 'string', maxLength: 200 }])),
          },
        },
      },
    },
  }, async (req, reply) => {
    const entries = Object.entries(req.body.settings || {});
    if (!entries.length) return reply.code(400).send({ error: 'No settings given', code: 'EMPTY_SETTINGS' });
    for (const [key, value] of entries) {
      const check = validateSetting(key, value);
      if (!check.ok) return reply.code(400).send({ error: check.error, code: check.code });
    }
    for (const [key, value] of entries) {
      await db.systemSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
      if (key === 'crawler_enabled') {
        if (value === 'false') { await crawlQueue.pause().catch(() => {}); await seedsQueue.pause().catch(() => {}); }
        if (value === 'true') { await crawlQueue.resume().catch(() => {}); await seedsQueue.resume().catch(() => {}); }
      }
    }
    // Search settings and provider switches are cached for 30 seconds; clear the cache now.
    app.clearProviderCache?.();
    await auditReq(db, req, 'admin.settings.update', entries.map(([k]) => k).join(','), Object.fromEntries(entries));
    return { settings: await db.systemSetting.findMany({ orderBy: { key: 'asc' } }) };
  });

  // ----- Search analytics (last 14 days from the analytics index) -----
  app.get('/api/v1/admin/analytics', guard, async () => {
    const empty = { available: false, windowDays: 14, daily: [], topQueries: [], zeroResultQueries: [], topDomains: [], totals: { searches: 0, externalResults: 0, avgTookMs: 0 } };
    try {
      const { body } = await os.search({
        index: NAMES.analytics,
        size: 0,
        body: {
          query: { range: { createdAt: { gte: 'now-14d' } } },
          aggs: {
            perDay: {
              date_histogram: { field: 'createdAt', calendar_interval: 'day', min_doc_count: 0, extended_bounds: { min: 'now-13d/d', max: 'now/d' } },
              aggs: { external: { sum: { field: 'externalCount' } } },
            },
            topQueries: { terms: { field: 'normalized', size: 10 } },
            zeroResults: { filter: { term: { resultCount: 0 } }, aggs: { q: { terms: { field: 'normalized', size: 8 } } } },
            topDomains: { terms: { field: 'domains', size: 10 } },
            external: { sum: { field: 'externalCount' } },
            avgTook: { avg: { field: 'tookMs' } },
          },
        },
      });
      const aggs = body.aggregations || {};
      return {
        available: true,
        windowDays: 14,
        totals: { searches: body.hits.total?.value ?? 0, externalResults: aggs.external?.value ?? 0, avgTookMs: Math.round(aggs.avgTook?.value || 0) },
        daily: (aggs.perDay?.buckets || []).map(b => ({ date: b.key_as_string || new Date(b.key).toISOString().slice(0, 10), searches: b.doc_count, externalResults: b.external?.value ?? 0 })),
        topQueries: (aggs.topQueries?.buckets || []).map(b => ({ query: b.key, searches: b.doc_count })),
        zeroResultQueries: (aggs.zeroResults?.q?.buckets || []).map(b => ({ query: b.key, searches: b.doc_count })),
        topDomains: (aggs.topDomains?.buckets || []).map(b => ({ domain: b.key, appearances: b.doc_count })),
      };
    } catch {
      return empty;
    }
  });

  // ----- Users -----
  app.get('/api/v1/admin/users', guard, async () => {
    const users = await db.user.findMany({ orderBy: { createdAt: 'desc' }, take: 200, select: { id: true, email: true, name: true, role: true, status: true, createdAt: true } });
    return { users };
  });

  app.post('/api/v1/admin/users', {
    ...guard,
    schema: {
      body: {
        type: 'object', required: ['email', 'password'], additionalProperties: false,
        properties: {
          email: { type: 'string', maxLength: 255 },
          password: { type: 'string', maxLength: 200 },
          name: { type: 'string', maxLength: 120 },
          role: { type: 'string', enum: ['webmaster', 'admin'], default: 'webmaster' },
        },
      },
    },
  }, async (req, reply) => {
    const email = String(req.body.email).trim().toLowerCase();
    const password = String(req.body.password);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply.code(400).send({ error: 'Enter a valid email address', code: 'INVALID_EMAIL' });
    if (password.length < 10) return reply.code(400).send({ error: 'Password must be at least 10 characters', code: 'WEAK_PASSWORD' });
    const exists = await db.user.findUnique({ where: { email } });
    if (exists) return reply.code(409).send({ error: 'An account with this email already exists', code: 'EMAIL_TAKEN' });
    const user = await db.user.create({
      data: { email, name: String(req.body.name || '').trim().slice(0, 120) || null, passwordHash: await hashPassword(password), role: req.body.role || 'webmaster', emailVerifiedAt: new Date() },
    });
    await auditReq(db, req, 'admin.user.create', email, { role: user.role });
    return reply.code(201).send({ user: { id: user.id, email: user.email, name: user.name, role: user.role, status: user.status, createdAt: user.createdAt } });
  });

  app.patch('/api/v1/admin/users/:id', {
    ...guard,
    schema: {
      params: ID_PARAM,
      body: { type: 'object', required: ['status'], additionalProperties: false, properties: { status: { type: 'string', enum: ['active', 'disabled'] } } },
    },
  }, async (req, reply) => {
    const user = await db.user.findUnique({ where: { id: Number(req.params.id) } });
    if (!user) return reply.code(404).send({ error: 'User not found', code: 'USER_NOT_FOUND' });
    if (user.role === 'admin' && req.body.status === 'disabled') {
      const admins = await db.user.count({ where: { role: 'admin', status: 'active' } });
      if (admins <= 1) return reply.code(400).send({ error: 'Cannot disable the last active admin', code: 'LAST_ADMIN' });
    }
    await db.user.update({ where: { id: user.id }, data: { status: req.body.status } });
    if (req.body.status === 'disabled') await db.userSession.deleteMany({ where: { userId: user.id } });
    await auditReq(db, req, 'admin.user.update', user.email, { status: req.body.status });
    return { user: { id: user.id, email: user.email, role: user.role, status: req.body.status } };
  });

  // ----- Blocked domains -----
  app.get('/api/v1/admin/blocked-domains', guard, async () => ({
    blocked: await db.blockedDomain.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }),
  }));

  app.post('/api/v1/admin/blocked-domains', {
    ...guard,
    schema: {
      body: { type: 'object', required: ['domain'], additionalProperties: false, properties: { domain: { type: 'string', maxLength: 2048 }, reason: { type: 'string', maxLength: 500 } } },
    },
  }, async (req, reply) => {
    const domain = toDomain(req.body.domain);
    if (!domain) return reply.code(400).send({ error: 'Enter a valid domain', code: 'INVALID_DOMAIN' });
    await db.blockedDomain.upsert({
      where: { domain },
      create: { domain, reason: req.body.reason || null, createdBy: String(req.actor?.id ?? 'admin') },
      update: { reason: req.body.reason || null },
    });
    // Remove existing documents and mark URLs as blocked.
    await os.deleteByQuery({ index: INDEX, body: { query: { term: { domain } } }, refresh: false }).catch(() => {});
    await db.discoveredUrl.updateMany({ where: { domain }, data: { status: 'blocked_domain', lastError: 'Domain blocked by admin' } }).catch(() => {});
    await auditReq(db, req, 'admin.domain.block', domain, { reason: req.body.reason || null });
    return reply.code(201).send({ domain });
  });

  app.delete('/api/v1/admin/blocked-domains/:domain', guard, async (req, reply) => {
    const domain = toDomain(req.params.domain);
    if (!domain) return reply.code(400).send({ error: 'Enter a valid domain', code: 'INVALID_DOMAIN' });
    const existing = await db.blockedDomain.findUnique({ where: { domain } });
    if (!existing) return reply.code(404).send({ error: 'Domain is not blocked', code: 'NOT_BLOCKED' });
    await db.blockedDomain.delete({ where: { domain } });
    await auditReq(db, req, 'admin.domain.unblock', domain);
    return { domain, blocked: false };
  });

  // ----- Spam reports and removal requests -----
  app.get('/api/v1/admin/spam-reports', guard, async () => {
    try {
      const [count, list] = await Promise.all([
        os.count({ index: INDEX, body: { query: { range: { spamScore: { gte: 0.85 } } } } }).then(r => r.body.count).catch(() => 0),
        os.search({
          index: INDEX, size: 25,
          body: { query: { range: { spamScore: { gte: 0.85 } } }, sort: [{ spamScore: 'desc' }], _source: ['url', 'domain', 'title', 'spamScore'] },
        }).then(r => r.body.hits.hits.map(h => h._source)).catch(() => []),
      ]);
      return { count, documents: list };
    } catch {
      return { count: 0, documents: [] };
    }
  });

  app.get('/api/v1/admin/removal-requests', guard, async () => {
    const rows = await db.removalRequest.findMany({ orderBy: { createdAt: 'desc' }, take: 200, include: { website: { select: { domain: true, userId: true } } } });
    return { requests: rows.map(r => ({ ...r, id: Number(r.id), domain: r.website.domain, website: undefined })) };
  });

  app.post('/api/v1/admin/removal-requests/:id', {
    ...guard,
    schema: {
      params: ID_PARAM,
      body: { type: 'object', required: ['decision'], additionalProperties: false, properties: { decision: { type: 'string', enum: ['approved', 'rejected'] } } },
    },
  }, async (req, reply) => {
    const request = await db.removalRequest.findUnique({ where: { id: Number(req.params.id) }, include: { website: true } });
    if (!request) return reply.code(404).send({ error: 'Removal request not found', code: 'REQUEST_NOT_FOUND' });
    if (request.status !== 'pending') return reply.code(409).send({ error: 'Request was already resolved', code: 'ALREADY_RESOLVED' });
    const actorId = req.actor?.type === 'user' ? req.actor.userId : null;
    if (req.body.decision === 'approved') {
      if (request.url) {
        await os.delete({ index: INDEX, id: sha(request.url) }).catch(() => {});
        await db.discoveredUrl.update({ where: { urlHash: sha(request.url) }, data: { status: 'removed', lastError: 'Removed by webmaster request' } }).catch(() => {});
        await db.indexingHistory.create({ data: { urlHash: sha(request.url), url: request.url, action: 'removed', reason: 'Webmaster removal request' } }).catch(() => {});
      } else {
        const domain = request.website.domain;
        await db.blockedDomain.upsert({ where: { domain }, create: { domain, reason: 'Webmaster removal request: ' + request.reason.slice(0, 200), createdBy: 'removal-request' }, update: {} });
        await os.deleteByQuery({ index: INDEX, body: { query: { term: { domain } } }, refresh: false }).catch(() => {});
        await db.discoveredUrl.updateMany({ where: { domain }, data: { status: 'removed', lastError: 'Removed by webmaster request' } }).catch(() => {});
      }
    }
    const updated = await db.removalRequest.update({
      where: { id: request.id },
      data: { status: req.body.decision, resolvedAt: new Date(), resolvedBy: actorId },
    });
    await auditReq(db, req, 'admin.removal.' + req.body.decision, request.url || request.website.domain);
    return { request: { ...updated, id: Number(updated.id), websiteId: updated.websiteId } };
  });

  // ----- Audit logs -----
  app.get('/api/v1/admin/audit-logs', guard, async req => {
    const take = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const logs = await db.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take, include: { user: { select: { email: true } } } });
    return { logs: logs.map(l => ({ ...l, id: Number(l.id), actor: l.user?.email || l.actorId || l.actorType, user: undefined })) };
  });
}
