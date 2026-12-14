# cape.rip

An independent community hub for [Cape Cellular](https://cape.co) users: a referral-code pool, crowdsourced speed tests, carrier comparisons, and a live mirror of Cape's service status.

Not affiliated with, endorsed by, or operated by Cape Cellular.

## What it does

- **Codes** — anyone can submit their referral code to a shared pool. Visitors see one at a time, picked at random and weighted by how often each has been shown, so less-seen codes come up first. Every code expires after 7 days.
- **Speeds** — runs a real download/upload/latency test against a Cloudflare Worker that only answers requests originating on Cape's network. Results are signed by the worker so the browser can't fabricate numbers.
- **Compare** — pricing and feature comparison against the major US carriers.
- **Status** — mirrors Cape's PagerDuty status page. The snapshot is cached at the edge for a minute, so pages never wait on the upstream.
- **About** — a plain-English rundown of what Cape is, what it costs, and what the privacy features actually do.

## Stack

- SvelteKit 2 (Svelte 5 runes) on **Cloudflare Workers**
- Tailwind 4
- **Cloudflare D1** (SQLite) via Drizzle
- Cloudflare Worker for speed tests (`worker/`, deployed separately)

> This fork replaces the original Node adapter + Postgres stack with the Cloudflare Workers runtime and D1. There is no long-running Node server and no `DATABASE_URL`.

## Deploy to Cloudflare

### 1. Prerequisites

- A Cloudflare account
- Node 22+
- `npx wrangler login` (or set `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`)

### 2. Create the D1 database

```sh
npx wrangler d1 create caperip
```

Copy the `database_id` it prints into `wrangler.jsonc` (replace the all-zero
placeholder).

### 3. Set secrets

```sh
npx wrangler secret put IP_HASH_SECRET      # openssl rand -hex 32
npx wrangler secret put COOKIE_SECRET       # openssl rand -hex 32
```

Optional:

```sh
npx wrangler secret put TURNSTILE_SECRET_KEY
npx wrangler secret put INDEXNOW_KEY
npx wrangler secret put PUBLIC_SPEEDTEST_URL   # e.g. https://speed.cape.rip
```

`PUBLIC_SPEEDTEST_URL` is also read at build time for the CSP `connect-src`;
set it in the build environment too (see the GitHub Actions workflow).

`PUBLIC_ORIGIN` (optional) changes the host used in `sitemap.xml` and
IndexNow; it defaults to `https://cape.rip`. The page canonical/OG tags are
still branded for cape.rip and would need editing for a new domain.

### 4. Apply migrations and deploy

```sh
npm ci
npm run db:migrate:remote
npm run deploy
```

`npm run deploy` builds the SvelteKit app and runs `wrangler deploy`. The first
deploy gives you a `*.workers.dev` URL. Add a custom domain under
**Workers & Pages → caperip → Settings → Domains & Routes**.

### Deploy from GitHub

Two options:

- **GitHub Actions** — `.github/workflows/deploy-cloudflare.yml` runs on pushes
  to `main`. Add repository secrets `CLOUDFLARE_API_TOKEN`,
  `CLOUDFLARE_ACCOUNT_ID`, and optionally `PUBLIC_SPEEDTEST_URL`.
- **Cloudflare Workers Builds** — connect the repository in the Cloudflare
  dashboard, set the build command to `npm run build` and the deploy command to
  `npx wrangler deploy`. Run `npm run db:migrate:remote` once (or from CI)
  before the first deploy.

If a deploy fails because the D1 `database_id` is still the placeholder, repeat
step 2.

## Local development

```sh
cp .env.example .dev.vars     # fill in IP_HASH_SECRET and COOKIE_SECRET
npm ci
npm run db:migrate:local
npm run dev
```

`npm run dev` runs Vite with Wrangler's local bindings (D1 included). The local
D1 database lives under `.wrangler/`. To test the production worker locally:

```sh
npm run cf:dev
```

### Schema changes

`src/lib/server/db/schema.ts` is the source of truth.

```sh
npm run db:generate       # writes drizzle/NNNN_name.sql
npm run db:migrate:local  # apply locally
npm run db:migrate:remote # apply to the deployed D1 database
```

Commit the generated migration with the schema change.

## Background work on Workers

Workers have no durable timers. The 15-minute cleanup (expired codes, old rate
events, 30-day fingerprint clearing) runs opportunistically via
`ctx.waitUntil` on the first request after the interval. The status snapshot is
cached in the edge Cache API for 60 seconds. Both are idempotent, so overlapping
isolates are safe.

## Speed test worker

The speed test needs the Cloudflare Worker in `worker/`:

```sh
cd worker
npx wrangler secret put RECEIPT_SECRET
npx wrangler deploy
```

Update `ALLOWED_ORIGINS` in `worker/wrangler.toml` to your deployed origin
(e.g. `https://cape.rip,https://caperip.example.workers.dev`), and point
`PUBLIC_SPEEDTEST_URL` at the worker. The worker only accepts requests from
Cape's ASN, so the test can only be exercised from a Cape connection.

## Privacy

No accounts, no analytics, no third-party trackers. IP addresses are only ever stored as an HMAC-SHA256 hash, used for rate limiting and de-duplication. Codes and rate-limit events are deleted after 7 days. Speed reports keep their hash for 30 days so duplicate and abuse checks still work, then it is cleared; the report itself is retained so the city averages stay accurate, but nothing in it points back to a submitter.

## License

MIT
