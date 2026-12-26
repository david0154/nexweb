# NexWeb Architecture

NexWeb is an independent search engine. It owns its crawler, discovered URL database, document index, ranking model and API. External providers are optional supplementary services only.

## Processes

| Process | Entry point | Role |
|---|---|---|
| API | `services/api/index.js` (port 4000) | Fastify API: search, suggest, auth, crawler controls, webmaster portal, admin dashboard. |
| Crawler | `services/crawler/index.js` | BullMQ workers for seeds, fetching, parsing, duplicate checks, indexing, link graph and recrawl scheduling. Can run as several replicas. |
| Web | `apps/search-web` (port 3000) | Next.js UI: home, search results, about, privacy, login, webmaster portal (`/webmaster`), admin dashboard (`/admin`), same-origin API proxy. |

Libraries used in-process by the API:

| Module | Role |
|---|---|
| `services/search-service` | Builds the OpenSearch query, runs internal search, calls the ranking service, then requests optional external providers and records analytics. |
| `services/ranking-service` | Pure ranking model (see below). |
| `services/provider-service` | Early-stage external provider abstraction (official Instant Answer API adapter), timeout, rate limit, Redis cache, deduplication and failure isolation. Provider names are visible in the admin dashboard only. |
| `packages/shared` | URL normalization, SSRF-safe fetch, SimHash near-duplicate fingerprints, text quality and spam heuristics, OpenSearch client and index mappings. |

Every module has one job and can be moved to its own process later. The crawler and API have no shared memory and talk only through MySQL, Redis/BullMQ and OpenSearch.

## Data stores

- **MySQL or Postgres (Prisma)**: application metadata. `prisma/schema.prisma` is MySQL (self-hosted Docker). `prisma/schema.postgres.prisma` is Postgres (Supabase, cloud). Same models in both. Tables: `users`, `user_sessions`, `websites`, `website_verifications`, `sitemaps`, `discovered_urls`, `crawl_jobs`, `crawl_history`, `indexing_history`, `domain_policies`, `blocked_domains`, `search_queries`, `provider_settings`, `system_settings`, `audit_logs`, `removal_requests`. The web index is never stored in MySQL.
- **OpenSearch**: six aliases, each pointing to a versioned index (`<alias>-v1`):
  - `nexweb-documents`: web documents (BM25 fields with English subfields, quality, spam, language, dates, tld).
  - `nexweb-domains`: domain reputation counters.
  - `nexweb-links`: link graph edges (source, target, anchor, nofollow).
  - `nexweb-crawl-history`: per-fetch history.
  - `nexweb-suggestions`: autocomplete (completion field) from titles, headings and past queries.
  - `nexweb-analytics`: per-search analytics with result domains for webmaster impressions.
- **Redis**: BullMQ queues (`seeds`, `crawl`), per-host politeness locks, provider cache and rate limits.

## Crawler pipeline

1. **Discover**: seeds (admin, webmaster, canonical, redirect), links, XML sitemaps, sitemap indexes, RSS/Atom feeds, robots.txt `Sitemap:` lines. Each URL is normalized (tracking parameters removed, hash removed, host lowercased) and deduplicated by URL hash.
2. **Policy check**: blocked domains, domain policy (`allowCrawl`, delay, page and depth budgets), max depth and max pages.
3. **robots.txt**: parsed per origin, cached one hour. Disallowed URLs are marked `blocked_robots`. Crawl-delay is respected; default delay is 2 s per host.
4. **Fetch**: SSRF-safe fetch. Localhost, private, link-local, CGNAT and reserved addresses are blocked both for the hostname and for the connected IP. Redirects are re-validated (up to 5 hops) and redirect targets are re-queued so their robots.txt is checked. 10 s timeout, 2 MB cap, 3 attempts with exponential backoff.
5. **Extract** (`extract.js`): title, description, headings, body text, language, canonical, `meta robots`, links, `nexweb-site-verification` meta, modified time. Removes script/style/navigation boilerplate.
6. **Quality and spam**: heuristic quality score and spam score (0..1), adult flag.
7. **Duplicate control**: exact content hash, then near-duplicate check using 64-bit SimHash stored in four 16-bit bands and Hamming distance ≤ 6. Canonical URLs on the same host are consolidated and discovered. Duplicates are not indexed.
8. **Link graph**: up to 200 outgoing edges per page indexed in `nexweb-links` with anchor text and nofollow flag.
9. **Index**: document stored in `nexweb-documents` with quality, spam, language, tld, dates, source. Domain counters updated in `nexweb-domains`. Titles/headings added to suggestions.
10. **Recrawl**: delayed BullMQ job re-queues the URL. The delay is the admin setting `recrawl_days` (default `RECRAWL_DAYS`, 7 days), read from MySQL at most every 30 seconds. A job id per URL prevents duplicates.

The crawler never bypasses CAPTCHAs, authentication, paywalls or access restrictions. `robots.txt` returning 5xx or 429 makes the fetch fail and retry later.

## Ranking model

OpenSearch BM25 (`multi_match`, field boosts `title^4`, `headings^2`, `description^2`, `text`, plus English analyzer subfields) retrieves up to 200 candidates. The ranking service recomputes a score between 0 and 1:

| Signal | Weight | Source |
|---|---|---|
| Lexical relevance | 0.38 | BM25 score normalized by the best candidate |
| Title relevance | 0.15 | Share of query terms in the title |
| Content relevance | 0.10 | Share of query terms in description, headings and URL |
| Content quality | 0.12 | Crawler quality score |
| Incoming link quality | 0.09 | Link graph in-degree and domain incoming links (log scale) |
| Freshness | 0.06 | Exponential decay from last modified or crawl date (half life 1 year) |
| Language relevance | 0.03 | Matches selected language filter |
| Spam resistance | 0.07 | `1 - spamScore` |

There are no paid placements. The weights live in `services/ranking-service/index.js` and are covered by tests.

## Search flow

1. Validate query and filters (language, region tld, time range, Safe Search, category). When the request has no Safe Search value, the admin setting `safe_search_default` applies.
2. Search `nexweb-documents` with BM25. If zero hits and the query has 3+ characters, retry with fuzziness and `minimum_should_match: 70%` and mark `correctedQuery`.
3. Load link and domain signals for candidates in two batched OpenSearch calls (optional; search still works without them).
4. Re-rank with the ranking service and return the requested page of 10.
5. External providers are on by default and start at the same time as the internal search, so results arrive faster. On page 1 only, when internal results are fewer than the threshold, the provider result is used. The threshold is the admin setting `external_min_results` (default `EXTERNAL_MIN_RESULTS`). Normalize, remove URLs already present in internal results, label each result with provider name and `external: true`.
6. Record analytics in OpenSearch and MySQL, and update query suggestions.
7. Response separates `results` (NexWeb index) and `external` (supplementary providers) and includes `externalProviders` statuses. Provider errors never fail the request.

External results are never written to the NexWeb document index.

## Security

- Helmet headers, strict CORS (closed by default), 256 KB body limit.
- Session auth: random token in an HTTP-only cookie; only its SHA-256 is stored. CSRF header `x-csrf-token` (double submit against the session) required for session-authenticated mutations.
- Argon2id password hashes (memory 19 MiB, 2 iterations, parallelism 1).
- Rate limits: 600 requests/minute per IP overall (API key exempt), 120/minute search, 180/minute suggest, 15/minute auth.
- JSON schemas validate every request body, query and params.
- Prisma parameterized queries protect against SQL injection. React escapes output. No `dangerouslySetInnerHTML` is used.
- SSRF protection in `safeFetch` and in optional Playwright rendering.
- Audit log for auth, webmaster and admin actions.
- Secrets stored in the database (provider config and API keys) are encrypted with AES-256-GCM when `ENCRYPTION_KEY` is set. Session tokens are stored only as SHA-256 hashes, and passwords use Argon2id.
- Webmaster users can only submit URLs on domains they verified. Verification checks are performed by NexWeb itself over public HTTPS or DNS.

## API reference

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/v1/search` | public | `q`, `page`, `lang`, `region`, `time`, `safe`, `category` |
| GET | `/api/v1/suggest` | public | Autocomplete |
| GET | `/api/v1/search/health` | public | OpenSearch health and provider status |
| POST | `/api/v1/auth/login` | public | Sign in (accounts exist only for admin and webmaster portals; search needs no account) |
| POST | `/api/v1/auth/logout` | cookie | Sign out |
| GET | `/api/v1/auth/me` | cookie | Current user |
| POST | `/api/v1/crawler/seeds` | admin | Queue up to 100 seed URLs |
| GET | `/api/v1/crawler/status` | admin | Queue counts, worker count, page status counts |
| GET | `/api/v1/crawler/queue` | admin | Jobs by status (`waiting`, `active`, `failed`, `delayed`) |
| POST | `/api/v1/crawler/pause`, `/resume` | admin | Pause or resume crawling |
| POST/GET | `/api/v1/webmaster/sites` | webmaster | Register or list websites |
| GET | `/api/v1/webmaster/sites/:id` | webmaster | Site detail, stats, sitemaps, verifications |
| POST | `/api/v1/webmaster/sites/:id/verify` | webmaster | `{ method: dns \| file \| meta }` |
| POST/GET | `/api/v1/webmaster/sitemaps` | webmaster | Submit or list sitemaps |
| POST | `/api/v1/webmaster/urls` | webmaster | Submit up to 100 URLs (200 per domain per day) |
| GET | `/api/v1/webmaster/index-status` | webmaster | Indexed/discovered counts and robots status |
| GET | `/api/v1/webmaster/crawl-errors` | webmaster | Blocked, failed and HTTP error URLs |
| POST/GET | `/api/v1/webmaster/removal-requests` | webmaster | Request removal of a URL or the domain |
| GET | `/api/v1/webmaster/performance` | webmaster | 30-day impressions and top queries |
| GET | `/api/v1/admin/dashboard` | admin | Totals, queues, search and quality metrics |
| GET | `/api/v1/admin/system-health` | admin | OpenSearch, MySQL, Redis health |
| GET | `/api/v1/admin/indexes` | admin | Status and document counts of all six search indexes (documents/pages, domains, links, crawl history, suggestions, analytics) |
| GET | `/api/v1/admin/providers` | admin | Provider list and state |
| PATCH | `/api/v1/admin/providers/:name` | admin | Enable or disable a provider, or store provider config (encrypted with `ENCRYPTION_KEY`) |
| GET/PATCH | `/api/v1/admin/settings` | admin | Read or change allowed settings |
| GET | `/api/v1/admin/users`, POST `/api/v1/admin/users`, PATCH `/api/v1/admin/users/:id` | admin | List users, create an admin or webmaster account, disable or enable |
| GET | `/api/v1/admin/analytics` | admin | 14-day search analytics: daily searches, top queries, zero-result queries, top domains |
| GET/POST/DELETE | `/api/v1/admin/blocked-domains` | admin | Blocked domains (blocking removes documents) |
| GET | `/api/v1/admin/spam-reports` | admin | High-spam documents |
| GET | `/api/v1/admin/removal-requests`, POST `/api/v1/admin/removal-requests/:id` | admin | Review removal requests (`approved` or `rejected`) |
| GET | `/api/v1/admin/audit-logs` | admin | Recent audit entries |

**Admin auth**: send `x-api-key: <ADMIN_API_KEY>` or sign in with an admin account. **Webmaster auth**: session cookie plus `x-csrf-token` for mutations.

Errors use `{ "error": "message", "code": "CODE" }`.
