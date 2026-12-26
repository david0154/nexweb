# NexWeb Environment Variables

Copy `.env.example` to `.env` and set the values. Never commit `.env`.

## Database and storage

| Variable | Default | Used by | Description |
|---|---|---|---|
| `DB_PASSWORD` | — | docker-compose | MySQL root password. Use letters and numbers only. Required by docker-compose. |
| `DATABASE_URL` | — | API, crawler | Database connection string. MySQL: `mysql://root:secret@mysql:3306/nexweb`. Supabase Postgres: `postgresql://postgres.[project]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require`. |
| `PRISMA_SCHEMA` | `prisma/schema.prisma` | Docker build, migrate | Schema to use. `prisma/schema.prisma` is MySQL. `prisma/schema.postgres.prisma` is Postgres (Supabase). The cloud compose file sets Postgres. |
| `OPENSEARCH_URL` | `http://localhost:9200` | API, crawler | OpenSearch endpoint. |
| `OS_SHARDS` | `1` | API, crawler | Number of primary shards for new indexes. Raise it for cloud clusters. |
| `OS_REPLICAS` | `0` | API, crawler | Number of replicas for new indexes. Use `1` or more in production. |
| `REDIS_URL` | empty | API, crawler | Full Redis URL, for example `rediss://default:pass@host:6379` (Upstash). Wins over `REDIS_HOST` and `REDIS_PORT`. `rediss://` turns on TLS. |
| `REDIS_HOST` | `localhost` | API, crawler | Redis host for BullMQ queues, crawl politeness locks and provider cache. |
| `REDIS_PORT` | `6379` | API, crawler | Redis port. |
| `REDIS_PASSWORD` | empty | API, crawler | Redis password. Leave unset when Redis has no password. |

## Authentication and security

| Variable | Default | Used by | Description |
|---|---|---|---|
| `ADMIN_API_KEY` | empty | API | Shared key for admin and crawler endpoints without a session. At least 24 characters. Send it in the `x-api-key` header. |
| `ADMIN_EMAIL` | empty | API | Email of the bootstrap administrator account. |
| `ADMIN_PASSWORD` | empty | API | Password for the bootstrap administrator. At least 10 characters. The account is created on API start only when no admin exists. |
| `ENCRYPTION_KEY` | empty | API | Encrypts secrets stored in the database (provider settings, API keys) with AES-256-GCM. 32 random bytes as base64 (44 chars) or hex (64 chars). Without it, secrets are stored as plain text. Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. |
| `WEB_ORIGIN` | empty | API | Comma separated list of browser origins allowed by CORS. Leave empty when the bundled web app uses its same-origin proxy. |
| `TRUST_PROXY` | `false` | API | Set to `true` when a reverse proxy forwards `X-Forwarded-For`. Needed for correct client IPs in logs and rate limits. |
| `COOKIE_SECURE` | `false` | API | Set to `true` when the site is served over HTTPS. Session cookies then carry the `Secure` flag. |
| `APP_URL` | `http://localhost:3000` | API | Public URL used in email verification and password reset links. |
| `SMTP_HOST` | empty | API | SMTP server host. Required to send account emails. |
| `SMTP_PORT` | `587` | API | SMTP server port. |
| `SMTP_SECURE` | `false` | API | Use `true` for implicit TLS, normally port 465. |
| `SMTP_USER` | empty | API | SMTP username. |
| `SMTP_PASSWORD` | empty | API | SMTP password. |
| `SMTP_FROM_NAME` | `NexWeb` | API | Sender display name. |
| `SMTP_FROM_EMAIL` | empty | API | Sender email address. |
| `LOG_LEVEL` | `info` | API | Fastify log level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`). |

## Crawler

| Variable | Default | Used by | Description |
|---|---|---|---|
| `CRAWLER_UA` | `NexWebBot/0.1 (+https://nexuzy.in)` | crawler | User-Agent sent to websites and used for robots.txt rules. |
| `MAX_DEPTH` | `2` | crawler | Maximum link depth from a seed URL. |
| `MAX_PAGES_PER_DOMAIN` | `200` | crawler | Maximum discovered URLs per domain. Domain policies override this. |
| `CRAWLER_CONCURRENCY` | `4` | crawler | Parallel crawl jobs per crawler worker process. |
| `RECRAWL_DAYS` | `7` | crawler | Default days before an indexed page is crawled again. The admin setting `recrawl_days` overrides it. The crawler reads the setting at most every 30 seconds. |
| `CRAWL_DEFAULT_DELAY_MS` | `2000` | crawler | Delay between requests to the same host when robots.txt sets no crawl-delay. Capped at 60 seconds. |
| `MAX_PAGE_BYTES` | `2000000` | crawler | Maximum response body size. Larger pages fail the fetch. |
| `FETCH_TIMEOUT_MS` | `10000` | crawler | Fetch timeout for each request. |
| `PLAYWRIGHT_ENABLED` | `false` | crawler | Render thin JavaScript pages with Playwright. Requires `npm install playwright` and a browser. URLs are still checked for public addresses. |
| `COMMON_CRAWL_ENABLED` | `true` | crawler | Enable Common Crawl as an extra source of seed URLs. The crawler discovers URLs from the Common Crawl CDX index and enqueues them for crawling. Set `false` to disable. |
| `COMMON_CRAWL_INDEX` | empty | crawler | Common Crawl index id to use. Leave empty to use the latest index. |
| `COMMON_CRAWL_TIMEOUT_MS` | `15000` | crawler | Request timeout in milliseconds for Common Crawl API calls. |
| `COMMON_CRAWL_LIMIT` | `50` | crawler | Maximum URLs to discover per CDX URL pattern. |
| `DUCKDUCKGO_DISCOVERY_ENABLED` | `true` | crawler | Enable DuckDuckGo-based URL discovery. Searches popular topics and enqueues discovered URLs. Set `false` to disable. |
| `DUCKDUCKGO_DISCOVERY_TERMS` | `30` | crawler | Number of discovery search terms to use (from the built-in list of 60+). |

## External search provider

| Variable | Default | Used by | Description |
|---|---|---|---|
| `DDG_ENABLED` | `true` | API | Enable the early-stage external provider (official Instant Answer API) for supplementary results. On by default so new instances have useful results while the NexWeb index grows. Set `false` to disable. The admin dashboard can override this setting. |
| `DDG_TIMEOUT_MS` | `3000` | API | Timeout for a provider request. |
| `DDG_RATE_PER_MIN` | `30` | API | Maximum provider requests per minute. |
| `DDG_CACHE_TTL_SEC` | `3600` | API | Cache lifetime for provider responses in Redis. |
| `EXTERNAL_MIN_RESULTS` | `10` | API | Default minimum internal results. External results are requested on page 1 only when NexWeb returns fewer internal results than this number. The admin setting `external_min_results` overrides it. |
| `SAFE_SEARCH_DEFAULT` | `moderate` | API | Default Safe Search level when a request does not choose one: `off`, `moderate` or `strict`. The admin setting `safe_search_default` overrides it. |

## Web app

| Variable | Default | Used by | Description |
|---|---|---|---|
| `API_URL` | `http://localhost:4000` | search-web | URL of the API as seen from the Next.js server (for the proxy and server components). |

## Database provider

Self-hosted Docker uses MySQL with `prisma/schema.prisma`. Cloud, Supabase and Vercel use Postgres with `prisma/schema.postgres.prisma`. Both schemas have the same models. The API and crawler code is the same for both.

## Index migration

`npm run reindex -- v2` copies every alias to a new versioned index and moves the aliases. `OS_SHARDS` and `OS_REPLICAS` apply to the new indexes.
