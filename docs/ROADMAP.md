# Status against the PID

## Built

- **Foundation**: Fastify API, Next.js web app, MySQL via Prisma with the full table set from the PID, OpenSearch with six versioned indexes and aliases, Redis, BullMQ.
- **Independent crawler**: seed and webmaster URL discovery, link discovery, XML sitemaps and sitemap indexes, RSS/Atom feeds, robots.txt sitemaps, robots.txt compliance, crawl-delay, per-host politeness, domain policy and budgets, blocked domains, user-agent, timeout, retries with exponential backoff, page size cap, depth limit, canonical consolidation, redirect re-queue, SSRF protection, optional Playwright rendering.
- **Independent index**: document index with language subfields, exact duplicate removal, SimHash near-duplicate detection, URL parameter normalization, redirect consolidation, quality and spam scores, link graph index, domain reputation counters, crawl history, indexing history, scheduled recrawling.
- **Search**: BM25 retrieval with field boosts, independent ranking service (relevance, title, content, quality, links, freshness, language, spam), fuzzy fallback, language/region/time/Safe Search filters, pagination, autocomplete (completion suggester from titles, headings and past queries).
- **Early-stage external provider**: backend provider abstraction, official Instant Answer API provider (on by default while the index grows), parallel to internal search, timeout, rate limit, Redis cache, deduplication, separate labelled section, failure isolation, enable/disable from environment or admin dashboard. External results are never stored in the index. Provider names are shown in the admin dashboard only, not on public pages.
- **Webmaster portal**: registration, DNS TXT / HTML file / meta tag verification, sitemap submission, URL submission with daily limits, index status, crawl errors, robots status, canonical/duplicate report, removal requests, 30-day search performance.
- **Admin dashboard**: totals, queues, workers, OpenSearch/MySQL/Redis health, search analytics, external provider usage, quality metrics, spam reports, blocked domains, removal request review, user management, settings, audit logs, crawl pause/resume.
- **Security**: Helmet, strict CORS, session cookies, Argon2id, CSRF protection, rate limiting, schema validation, SSRF prevention, audit logging, tests for SSRF, extraction, SimHash, ranking, text heuristics, provider dedupe, query building and auth.
- **Deployment**: Docker Compose self-hosted edition (MySQL), cloud Compose file (Supabase Postgres, Redis URL/TLS, external OpenSearch), Vercel guide for the web app, Oracle Cloud guide, migration and reindex scripts, backup guidance.
- **Encryption**: AES-256-GCM application encryption for secrets stored in the database (provider config and API keys) using `ENCRYPTION_KEY`.
- **Admin index view**: status and document counts of all six OpenSearch indexes (documents, domains, links, crawl history, suggestions, analytics).

## Not built yet

- Non-web search categories (Images, News, Videos, Maps, Shopping, Books). The UI shows them as planned; the API rejects them with `CATEGORY_NOT_AVAILABLE`.
- Personal search history sync across devices, user language preference storage (language filter works per request; browser language defaults are not yet applied).
- Dedicated ranking evaluation dataset and offline relevance measurement tooling.
- Additional external providers beyond the current early-stage provider.
- Automated cloud templates (Terraform / Kubernetes manifests) and an out-of-the-box monitoring stack.
- Running the crawler on serverless platforms: the crawler needs an always-on host (Docker on a VM is the easy path).
- Hosting the API itself on Vercel serverless functions: the API runs as a container today.
- Two-way domain verification (only DNS TXT, HTML file and meta tag are supported, as required).
- Actual production migration files: schema changes are applied with `prisma db push`; if you need versioned SQL migrations, run `prisma migrate dev` against a development database and commit the files.
