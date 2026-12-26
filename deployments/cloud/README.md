# Cloud deployment: Vercel, Supabase, Upstash, Oracle Cloud

NexWeb runs on three kinds of host from the same code:

- Web UI (Next.js): Vercel, or the Docker web service.
- API and crawler (Node.js): an always-on host such as an Oracle Cloud free VM with Docker. The crawler needs a long-running process, so it cannot run on Vercel serverless functions.
- Data: Supabase Postgres (database), a Redis service such as Upstash (queues and cache), and OpenSearch.

The web app reaches the API through its same-origin proxy (`/api/*`), so the browser never calls the API cross-origin.

## 1. Supabase (Postgres database)

1. Create a Supabase project.
2. Copy the connection string from Project Settings > Database. Use the connection pooler on port `6543` and add `?pgbouncer=true&sslmode=require`.
3. Set `DATABASE_URL` to that string. The cloud compose file runs `prisma db push` with `prisma/schema.postgres.prisma`.
4. To create the tables by hand instead: `DATABASE_URL=... npm run prisma:push:pg`.

## 2. Redis, OpenSearch and API host (Oracle Cloud or any VM)

On an Ubuntu VM (Oracle Cloud Always Free works):

```bash
# Docker Engine + Compose plugin, then:
git clone <your-repo> nexweb && cd nexweb
cp deployments/cloud/env.example .env
```

A ready-made cloud environment file is in [env.example](env.example). Fill the empty values.

Fill `.env`:

```dotenv
DATABASE_URL=postgresql://postgres.[project]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require
REDIS_URL=rediss://default:[password]@[host]:6379
OPENSEARCH_URL=https://[user]:[password]@[opensearch-host]:9200
ENCRYPTION_KEY=[32 random bytes base64]
ADMIN_API_KEY=[24+ random characters]
ADMIN_EMAIL=you@example.com
ADMIN_PASSWORD=[10+ characters]
COOKIE_SECURE=true
TRUST_PROXY=true
```

`ENCRYPTION_KEY` example: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.

Start the cloud stack (API, crawler, web; external data services):

```bash
npm run cloud:up
# same as: docker compose -f deployments/cloud/docker-compose.yml up -d --build
```

Open port 3000 (or put nginx/Caddy with HTTPS in front). On Oracle Cloud, open the port in the VCN security list and in the instance firewall (`sudo iptables` or `ufw`). Scale crawler workers with `--scale crawler=2` on the same command.

Hosted OpenSearch alternatives you can set as `OPENSEARCH_URL`: OpenSearch Service on AWS, Elastic Cloud (OpenSearch-compatible endpoints), or a small OpenSearch container on the same VM.

## 3. Vercel (web app)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fnexuzy%2Fnexweb&root-directory=apps%2Fsearch-web&env=API_URL)

Use the button, or import the repository in Vercel and set:

- **Root Directory**: `apps/search-web` (a `vercel.json` in that folder sets the framework and build command)
- **Framework Preset**: Next.js
- **Environment Variable**: `API_URL=https://api.your-domain.example` (the public HTTPS address of the API container behind your reverse proxy; use the internal tunnel or public IP URL if no domain yet).

Deploy. The web app calls `API_URL` from its server code and proxies `/api/*` requests for the browser.

When the API runs behind HTTPS, set `WEB_ORIGIN=https://your-app.vercel.app` on the API only if something calls the API directly from the browser. The bundled proxy does not need it.

## 4. First run checklist

1. `docker compose -f deployments/cloud/docker-compose.yml logs -f api` shows the bootstrap admin and index creation.
2. Add seeds with the admin key (inside the API container):
   `docker compose ... exec api node -e "fetch('http://localhost:4000/api/v1/crawler/seeds',...)"`
3. Sign in at `https://your-app.vercel.app/login` with `ADMIN_EMAIL` and open `/admin`.
4. Check **Search indexes** in the admin dashboard: all six indexes should show `ok`.
5. Backups: Supabase has automated backups. For OpenSearch, use snapshots to S3-compatible storage.
