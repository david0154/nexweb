# NexWeb Deployment

Two editions share the same code: self-hosted (one Linux server, Docker Compose) and cloud (multiple machines, same containers).

## Interface screenshots

| Home page | Sign in |
| --- | --- |
| ![NexWeb home page](screenshots/home.png) | ![NexWeb sign in page](screenshots/login.png) |

After sign-in, the Webmaster portal is at `/webmaster` and the Admin dashboard is at `/admin`.

## A. Self-hosted edition

Requirements: Linux server, Docker Engine with Compose v2, at least 4 GB RAM, and the kernel setting for OpenSearch.

```bash
sudo sysctl -w vm.max_map_count=262144
cp .env.example .env
# Set DB_PASSWORD, ADMIN_API_KEY (24+ chars), and optionally ADMIN_EMAIL and ADMIN_PASSWORD
docker compose up -d --build
```

Open `http://SERVER:3000`.

### What starts

| Service | Purpose | Port |
|---|---|---|
| `web` | Next.js UI and API proxy | 3000 (published) |
| `api` | Fastify API | 4000 (internal only) |
| `crawler` | Crawler workers | none |
| `migrate` | Runs `prisma db push` once, then exits | none |
| `mysql` | MySQL 8.4 | internal only |
| `redis` | Redis 7 with append-only persistence | internal only |
| `opensearch` | OpenSearch 2.19 single node | internal only |

The API creates the OpenSearch indexes and aliases on first start.

### First steps

1. Add seed sites (admin API key):

```bash
curl -X POST http://localhost:4000/api/v1/crawler/seeds \
  -H "content-type: application/json" -H "x-api-key: $ADMIN_API_KEY" \
  -d '{"urls":["https://example.com"]}'
```

Inside Docker, use `docker compose exec api node -e "..."` or `docker compose exec crawler node -e "..."` since port 4000 is internal.

2. Check crawler status:

```bash
curl http://localhost:4000/api/v1/crawler/status -H "x-api-key: $ADMIN_API_KEY"
```

3. Sign in at `/login` with the bootstrap admin account (or register a webmaster account) and open `/admin` or `/webmaster`.

### Database migrations

`docker compose up` runs `npx prisma db push --skip-generate` in the `migrate` service before the API and crawler start. After changing `prisma/schema.prisma`, rebuild the image and run:

```bash
docker compose run --rm migrate
```

For manual use outside Docker:

```bash
npm install
DATABASE_URL=mysql://user:pass@host:3306/nexweb npm run prisma:push
```

### Index migration

To change mappings safely, edit `MAPPINGS` in `packages/shared/indexes.js`, then:

```bash
docker compose exec api npm run reindex -- v2
```

The script copies each alias to `<alias>-v2`, moves the aliases atomically and keeps the old indexes for rollback. To roll back, point the aliases back with `_aliases` operations in OpenSearch.

### Backup and restore

Volumes: `mysql`, `redis`, `os`.

Backup while running (MySQL dump):

```bash
docker compose exec mysql sh -c 'exec mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" nexweb' > nexweb.sql
docker compose exec api npm run reindex -- backup   # optional: snapshot documents to a new version
docker run --rm -v nexweb_mysql:/data -v "$PWD":/backup alpine tar czf /backup/mysql-vol.tgz -C /data .
docker run --rm -v nexweb_os:/data -v "$PWD":/backup alpine tar czf /backup/os-vol.tgz -C /data .
docker run --rm -v nexweb_redis:/data -v "$PWD":/backup alpine tar czf /backup/redis-vol.tgz -C /data .
```

Restore with the stack stopped (`docker compose stop`), unpack the volumes into the same names, then start. Import the SQL dump with `docker compose exec -T mysql mysql -uroot -p"$MYSQL_ROOT_PASSWORD" nexweb < nexweb.sql`. OpenSearch can also rebuild documents from a restored MySQL database by re-queuing URLs.

### HTTPS and reverse proxy

Terminate TLS at a reverse proxy (for example nginx or Caddy) in front of port 3000. Set `COOKIE_SECURE=true` and `TRUST_PROXY=true` in `.env`, and forward `X-Forwarded-For`. Do not publish MySQL, Redis, OpenSearch or the API port.

### Scale crawl workers

```bash
docker compose up -d --scale crawler=4
```

BullMQ distributes jobs; per-host politeness is enforced through Redis locks shared by all workers.

## B. Cloud edition

Use the same images and code. A step-by-step guide for **Vercel + Supabase + Oracle Cloud** is in [deployments/cloud/README.md](../deployments/cloud/README.md). Short version:

- **Database**: Supabase Postgres. Use `prisma/schema.postgres.prisma` (the cloud compose file selects it with `PRISMA_SCHEMA`). Connection strings need `?pgbouncer=true&sslmode=require`.
- **Redis**: a TLS Redis URL such as Upstash in `REDIS_URL=rediss://...`.
- **API and crawler**: `cp deployments/cloud/env.example .env`, fill it in, then `npm run cloud:up` (same as `docker compose -f deployments/cloud/docker-compose.yml up -d --build`) on an always-on VM (Oracle Cloud Always Free is enough). The crawler needs a long-running process and cannot run on Vercel serverless functions.
- **Web UI**: deploy `apps/search-web` to Vercel with `API_URL` set to the API HTTPS URL. Vercel proxies `/api/*` from the browser to the API.
- **Secrets**: set `ENCRYPTION_KEY` so provider settings and API keys are encrypted in the database. Session cookies are HTTP-only and CSRF protected; use `COOKIE_SECURE=true` with HTTPS.

Recommended cloud layout:

- **Web/API**: two or more API replicas behind a load balancer, one or more web replicas. Run the web app with `API_URL` pointing at an internal load balancer for the API.
- **Crawler**: separate worker pool or autoscaling group, possibly on its own network. Workers need egress to the public web and access to MySQL, Redis and OpenSearch only. They need no inbound ports. This network isolation limits SSRF impact.
- **OpenSearch**: managed or self-managed cluster with at least 3 nodes, `OS_SHARDS` and `OS_REPLICAS` set for the cluster (for example 3 shards, 1 replica). Use snapshots for backup.
- **MySQL**: managed or replicated primary with automated backups and point-in-time recovery.
- **Redis**: managed or replica setup with persistence. BullMQ needs a single primary for queue writes.
- **Object storage (S3-compatible)**: store database dumps, OpenSearch snapshots and logs. Set a lifecycle policy for retention.
- **Monitoring**: scrape `/api/v1/search/health` and `/api/v1/admin/system-health` (admin key), container logs and queue depth. Alert on failed queue growth, OpenSearch red status and provider error rate.
- **Disaster recovery**: documented restore of MySQL dump, OpenSearch snapshot and Redis snapshot (queues can be rebuilt by re-queuing discovered URLs from MySQL).

Environment differences: set `WEB_ORIGIN` if a browser calls the API cross-origin, `TRUST_PROXY=true` behind a proxy, `COOKIE_SECURE=true` with HTTPS, `OS_SHARDS`/`OS_REPLICAS` for the cluster.

## Configuration checklist

- [ ] `DB_PASSWORD` and `ADMIN_API_KEY` are strong and unique.
- [ ] `COOKIE_SECURE=true` and HTTPS in production.
- [ ] `TRUST_PROXY=true` only when a trusted proxy sets `X-Forwarded-For`.
- [ ] OpenSearch, MySQL, Redis and API ports are not reachable from the internet.
- [ ] `DDG_ENABLED` reflects your decision on external providers.
- [ ] Backups are scheduled and a restore was tested.

## Optional Playwright rendering

Playwright is not installed by default. To render thin JavaScript pages:

```bash
npm install playwright && npx playwright install chromium
```

Build the crawler image with Playwright and Chromium, then set `PLAYWRIGHT_ENABLED=true`. The renderer blocks requests to non-public addresses.
