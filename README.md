<p align="center">
  <img src="apps/search-web/public/logo.png" width="340" alt="NexWeb logo" />
</p>

<h1 align="center">NexWeb</h1>

<p align="center">An independent, open-source web search engine with its own crawler, index and ranking.</p>

<p align="center">
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-1.0.0-0f766e.svg" alt="Version 1.0.0" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22c55e.svg" alt="MIT license" /></a>
  <a href="https://github.com/nexuzy/nexweb"><img src="https://img.shields.io/github/stars/nexuzy/nexweb?style=social" alt="GitHub stars" /></a>
  <img src="https://img.shields.io/badge/Node.js-22%2B-339933.svg" alt="Node.js 22+" />
  <img src="https://img.shields.io/badge/Next.js-15-black.svg" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/Fastify-5-black.svg" alt="Fastify 5" />
  <img src="https://img.shields.io/badge/OpenSearch-2-orange.svg" alt="OpenSearch 2" />
  <img src="https://img.shields.io/badge/Database-MySQL%20%7C%20PostgreSQL-blue.svg" alt="MySQL or PostgreSQL" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED.svg" alt="Docker Compose" />
  <img src="https://img.shields.io/badge/tests-34%20passing-brightgreen.svg" alt="Tests passing" />
</p>

NexWeb is built by Nexuzy Lab. It runs its own web crawler, stores page metadata in MySQL or PostgreSQL, keeps searchable documents in its own OpenSearch indexes, and ranks results with its own ranking model. During the early stage, an external provider adds supplementary results in a separate, clearly marked section. External results are never stored in the NexWeb index.

> **Star this project** if you find it useful. It helps other people find NexWeb.

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [How it works](#how-it-works)
- [Quick start with Docker](#quick-start-with-docker)
- [Cloud: Vercel + Supabase + Oracle Cloud](#cloud-vercel--supabase--oracle-cloud)
- [Local development](#local-development)
- [Using NexWeb](#using-nexweb)
- [Configuration](#configuration)
- [Tests](#tests)
- [Security](#security)
- [Documentation](#documentation)
- [License](#license)

## Screenshots

| Home page | Sign in |
| --- | --- |
| ![NexWeb home page](docs/screenshots/home.png) | ![NexWeb sign in page](docs/screenshots/login.png) |

More pages: `/search` (results, filters, source labels), `/webmaster` (site verification, sitemaps, crawl errors), `/admin` (index status, crawler controls, providers, blocked domains, audit logs), `/about`, `/privacy`.

## Features

- **Independent crawler** (`services/crawler`): seed, link, sitemap, sitemap index, RSS/Atom, robots.txt sitemap and webmaster discovery; robots.txt and crawl-delay; per-host politeness; domain budgets and policies; blocked domains; SSRF-safe fetch; quality and spam scoring; exact and near-duplicate detection (SimHash); link graph; scheduled recrawl; optional Playwright rendering.
- **Independent index** (`packages/shared`): six versioned OpenSearch indexes behind aliases: documents (web pages), domains and page counts, links, crawl history, suggestions, search analytics. Reindex to a new version with one command.
- **Independent ranking** (`services/ranking-service`): BM25 retrieval, then re-ranking by title and content match, quality, incoming link signals, freshness, language and spam resistance. No paid placements.
- **Search** (`services/search-service`): language, region, time and Safe Search filters; pagination; fuzzy fallback; autocomplete.
- **External provider for early coverage** (`services/provider-service`): a backend provider abstraction that adds supplementary results while the NexWeb index grows. On by default and fully controlled by the admin dashboard. It runs in parallel with the internal search for speed, and has timeout, rate limit, Redis cache, deduplication, labels and failure isolation.
- **API** (`services/api`): Fastify with session auth (Argon2id), CSRF protection, rate limits, validation, audit logs, webmaster endpoints and admin endpoints.
- **Web** (`apps/search-web`): Next.js with a modern home page, search results, autocomplete, sign in, Webmaster portal and Admin dashboard. Search needs no account.
- **Encryption**: AES-256-GCM for secrets stored in the database (`ENCRYPTION_KEY`). Session tokens are stored only as hashes.
- **Deploy anywhere**: Docker Compose (self-hosted with MySQL), cloud Compose (Supabase Postgres, Redis URL, external OpenSearch), Vercel for the web app.

## How it works

```text
Web UI (Next.js) ──/api/* proxy──▶ API (Fastify) ──▶ MySQL / PostgreSQL   (users, sites, crawl state)
                                      │  ├──────────▶ OpenSearch          (documents, domains, links, history, suggestions, analytics)
                                      │  ├──────────▶ Redis               (queues, locks, provider cache)
                                      │  └──────────▶ External provider   (early-stage results, labelled, never stored)
                                      ▼
Crawler (BullMQ workers) ── robots.txt, crawl-delay, SSRF guard ──▶ public web
```

1. The crawler fetches pages, checks robots.txt, crawl-delay and domain policy, extracts content, runs duplicate and quality checks, records links and indexes the page in OpenSearch.
2. Search retrieves candidates from the NexWeb documents index with BM25, re-ranks them with the ranking service, and shows results from the NexWeb index first.
3. If NexWeb has few internal results and an external provider is enabled, supplementary results appear in a separate "Additional Web Results" section with the provider name.
4. The Webmaster portal lets site owners verify a domain, submit sitemaps and URLs, see index status, crawl errors and 30-day performance, and request removal.
5. The Admin dashboard shows totals, queue state, system health, index status, search quality, providers, blocked domains, removal requests, users, settings and audit logs.

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start with Docker

Requirements: a Linux server (2 CPU, 4 GB RAM is enough), Docker Engine with Compose v2.

```bash
# OpenSearch needs a higher virtual memory limit
sudo sysctl -w vm.max_map_count=262144

cp .env.example .env
# Edit .env and set:
#   DB_PASSWORD      MySQL root password (letters and numbers)
#   ADMIN_API_KEY    24+ random characters
#   ENCRYPTION_KEY   32 random bytes, base64 (44 chars)
#   ADMIN_EMAIL and ADMIN_PASSWORD (creates the first admin on start)

docker compose up -d --build
```

Open `http://SERVER:3000`.

Generate secrets:

```bash
node -e "console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('base64'))"
node -e "console.log('ADMIN_API_KEY=' + require('crypto').randomBytes(24).toString('hex'))"
```

The `migrate` service applies the Prisma schema, the `api` service creates the OpenSearch indexes, and the `crawler` service starts workers. The API, MySQL, Redis and OpenSearch ports stay internal.

### Add seed sites

Port 4000 is internal, so run the request inside the API container:

```bash
docker compose exec api node -e "fetch('http://localhost:4000/api/v1/crawler/seeds',{method:'POST',headers:{'content-type':'application/json','x-api-key':process.env.ADMIN_API_KEY},body:JSON.stringify({urls:['https://example.com']})}).then(r=>r.text()).then(console.log)"
```

Crawler endpoints (same `x-api-key` header): `GET /api/v1/crawler/status`, `GET /api/v1/crawler/queue`, `POST /api/v1/crawler/pause`, `POST /api/v1/crawler/resume`.

Scale crawl workers on the same host:

```bash
docker compose up -d --scale crawler=3
```

## Cloud: Vercel + Supabase + Oracle Cloud

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fnexuzy%2Fnexweb&root-directory=apps%2Fsearch-web&env=API_URL)

Same code, different data services. The web app runs on Vercel (root directory `apps/search-web`). The API and crawler run on an always-on VM (Oracle Cloud Always Free works) because the crawler needs a long-running process. Copy `deployments/cloud/env.example` to `.env` on the VM and fill it in.

| Part | Where | Setting |
| --- | --- | --- |
| Web UI | Vercel (root directory `apps/search-web`) | `API_URL` = public HTTPS URL of the API |
| Database | Supabase Postgres | `DATABASE_URL` (pooler, `?pgbouncer=true&sslmode=require`), `PRISMA_SCHEMA=prisma/schema.postgres.prisma` |
| Queues and cache | Upstash Redis or any Redis | `REDIS_URL=rediss://...` |
| Search index | Hosted OpenSearch or a container on the VM | `OPENSEARCH_URL` |
| API and crawler | Oracle Cloud / any VM with Docker | `docker compose -f deployments/cloud/docker-compose.yml up -d --build` |

Full step-by-step guide: [deployments/cloud/README.md](deployments/cloud/README.md).

## Local development

Start MySQL, Redis and OpenSearch (or use the Docker services), then:

```bash
cp .env.example .env    # set DATABASE_URL, OPENSEARCH_URL, REDIS_HOST, ADMIN_API_KEY
npm install
npm run prisma:generate
npm run prisma:push
npm run api             # terminal 1: API on port 4000
npm run crawler         # terminal 2: crawler workers
cd apps/search-web && npm install && npm run build && npm start   # terminal 3: web on port 3000 (API_URL=http://localhost:4000)
```

For Postgres instead of MySQL: `npm run prisma:generate:pg` and `npm run prisma:push:pg`.

## Using NexWeb

Searching needs no account. Accounts exist only for the admin and webmaster portals. Sign in at `/login` with `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

1. **Admin dashboard** (`/admin`):
   - Search analytics (last 14 days): daily searches chart, top queries, zero-result queries, top domains, response time and external result usage.
   - Totals, crawl queue, workers, OpenSearch/MySQL/Redis health.
   - Search indexes table: documents (web pages), domains and page counts, links, crawl history, suggestions, analytics.
   - Pause or resume crawling; failed job list.
   - External providers: enable or disable. Results always stay labelled and are never stored.
   - Settings: `recrawl_days` (1-365), `external_min_results` (0-50), `safe_search_default`, `crawler_enabled`. The API and crawler apply changes within 30 seconds.
   - Blocked domains (also removes their documents), spam reports, removal requests, audit logs.
   - Users: create admin or webmaster accounts, disable or enable them.
3. **Webmaster portal** (`/webmaster`):
   - Register a domain, then verify ownership with one of: DNS TXT record (`nexweb-verify=TOKEN`), HTML file (`/nexweb-verify-TOKEN.txt`), or meta tag (`nexweb-site-verification`).
   - Submit sitemaps and URLs (up to 100 per request, 200 per domain per day).
   - See discovered and indexed counts, duplicates, robots.txt blocks, crawl errors, last crawl time, and 30-day impressions.
   - Request removal of a page or the whole domain.
   - Verification does not force indexing. robots.txt rules, crawl-delay, quality checks and duplicate checks still apply.
4. **Search** (`/` and `/search`): filters for language, region, time and Safe Search; source badges separate "NexWeb index" results from external provider results.

## Configuration

Every environment variable is documented in [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md). The most important:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | MySQL or Postgres (Supabase) connection string |
| `OPENSEARCH_URL` | OpenSearch endpoint |
| `REDIS_URL` or `REDIS_HOST` / `REDIS_PORT` | Redis for queues and cache (`rediss://` enables TLS) |
| `ADMIN_API_KEY` | Key for admin and crawler endpoints (24+ chars) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Bootstrap admin account (created once) |
| `ENCRYPTION_KEY` | Encrypts stored secrets with AES-256-GCM |
| `CRAWLER_UA`, `MAX_DEPTH`, `MAX_PAGES_PER_DOMAIN`, `CRAWL_DEFAULT_DELAY_MS`, `RECRAWL_DAYS` | Crawler behaviour |
| `EXTERNAL_MIN_RESULTS`, `SAFE_SEARCH_DEFAULT` | External results threshold and Safe Search default (the provider switch is in the admin dashboard and in [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md)) |
| `API_URL` | API address for the web app |
| `COOKIE_SECURE`, `TRUST_PROXY` | Set with HTTPS and a reverse proxy |

API overview and error format are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#api-reference). Deployment, backups and reindexing are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Tests

```bash
npm test
```

Covers SSRF blocking and URL normalization, HTML extraction, SimHash near-duplicates, ranking, quality/spam/language heuristics, provider deduplication, search query building, settings validation, password hashing, API key checks and encryption.

## Security

- Helmet headers, strict CORS (closed by default), 256 KB body limit, JSON schema validation.
- Sessions: random token in an HTTP-only cookie, stored only as a SHA-256 hash. CSRF header required for session mutations.
- Argon2id password hashes. Rate limits on all endpoints. Audit log for auth, webmaster and admin actions.
- SSRF protection: the crawler and domain verification block localhost, private, link-local (cloud metadata), CGNAT and reserved addresses, including through redirects and DNS rebinding.
- Do not expose the API, MySQL, Redis or OpenSearch ports. Firewall crawler hosts from internal networks.
- Set `COOKIE_SECURE=true` and `TRUST_PROXY=true` behind HTTPS.

## Documentation

- [Architecture, pipeline, ranking, API reference](docs/ARCHITECTURE.md)
- [Deployment: self-hosted, cloud, Vercel + Supabase, Oracle Cloud, backups](docs/DEPLOYMENT.md)
- [Environment variables](docs/ENVIRONMENT.md)
- [Cloud guide](deployments/cloud/README.md)
- [Changelog](CHANGELOG.md)
- [Status against the project plan](docs/ROADMAP.md)

## License

NexWeb is released under the [MIT License](LICENSE). Copyright (c) 2026 Nexuzy Lab.

<p align="center">
  <a href="https://github.com/nexuzy/nexweb"><img src="https://img.shields.io/github/stars/nexuzy/nexweb?style=social" alt="Star NexWeb on GitHub" /></a>
</p>
