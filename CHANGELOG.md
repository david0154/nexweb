# Changelog

All notable changes to NexWeb are listed in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
NexWeb uses [Semantic Versioning](https://semver.org/).

## [1.0.0] - 2026-12-26

First public release of NexWeb, an independent open-source web search engine by Nexuzy Lab.

### Added

- **Independent web crawler**
  - URL discovery from seeds, page links, XML sitemaps, sitemap indexes, RSS/Atom feeds, robots.txt sitemap lines, canonical URLs, redirects and webmaster submissions.
  - robots.txt compliance, crawl-delay, per-host politeness, domain page and depth budgets, domain policies, blocked domains and configurable user agent.
  - SSRF protection for all fetched URLs and redirects, including localhost, private, link-local, metadata, CGNAT and reserved addresses.
  - HTML extraction of title, description, headings, text, language, canonical and links, with quality, spam and adult-content heuristics.
  - Exact duplicate removal by content hash and near-duplicate detection with 64-bit SimHash bands.
  - Link graph index, domain reputation counters, crawl history, indexing history, crawl job tracking and scheduled recrawling.
  - Optional Playwright rendering for thin JavaScript pages.
- **Independent index**
  - OpenSearch indexes with versioned aliases: documents, domains, links, crawl history, suggestions and search analytics.
  - Language-aware fields, index recreation on start and a versioned reindex migration script.
- **Independent ranking and search**
  - BM25 retrieval followed by the NexWeb ranking service: title and content match, content quality, incoming link signals, freshness, language and spam resistance. No paid placements.
  - Filters for language, region, time and Safe Search, pagination, fuzzy fallback and autocomplete.
- **Early-stage external provider**
  - Backend provider abstraction that adds supplementary results in a separate, clearly marked section while the NexWeb index grows.
  - Runs in parallel with the internal search, with timeout, rate limit, Redis cache, URL deduplication, failure isolation and never writes to the NexWeb index.
  - On by default. Admins can enable or disable it from the admin dashboard or with an environment variable.
- **Web interface**
  - Modern home page, search results page with source badges, filters and pagination, autocomplete with recent searches, About, Privacy and sign-in pages.
  - Webmaster portal: domain registration, DNS TXT / HTML file / meta tag verification, sitemap and URL submission with daily limits, index status, crawl errors, removal requests and 30-day performance.
  - Admin dashboard: totals, crawler controls, system health, search indexes status, 14-day search analytics, search quality, providers, settings, blocked domains, spam reports, removal requests, users, audit logs.
- **Accounts and security**
  - Accounts only for the admin and webmaster portals. Searching needs no account.
  - Session authentication with HTTP-only cookies, Argon2id password hashes, CSRF protection, session tokens stored as hashes.
  - Helmet headers, strict CORS, rate limits, JSON schema validation, audit logging.
  - AES-256-GCM encryption for provider settings and secrets stored in the database.
- **Deployment**
  - Self-hosted Docker Compose edition with MySQL, Redis, OpenSearch and web.
  - Cloud edition with Supabase Postgres, TLS Redis URL and external OpenSearch; Vercel guide and config for the web app; Oracle Cloud guide.
  - Backup, restore and index migration instructions.
- **Project files**
  - MIT license, documentation for architecture, deployment and environment variables, tests for the critical modules.

[1.0.0]: https://github.com/nexuzy/nexweb/releases/tag/v1.0.0
