# Deploying the v2 API on Vercel

The v2 TypeScript API (`services/api/src`) runs as a Vercel serverless
function in the same project as the website. Routing after this change:

- `/api/v1/*` → `api/v2.ts` → v2 Express app (guest jobs, WhatsApp OTP
  auth, profile, applications, employer jobs, location check)
- other `/api/*` → `api/v2.ts` → 404. The legacy JavaScript/SQLite API
  has been deleted; it returned phone numbers and must not come back.

Production deploys come from `main` only (`git.deploymentEnabled` in
`vercel.json`); branch previews stay off.

## Databases: primary and fallback

The v2 API uses two hosted Postgres databases:

- **Primary** (`DATABASE_URL`) — serves all traffic normally.
- **Fallback** (`DATABASE_URL_FALLBACK`, optional) — used only if the
  primary is unreachable.

This is availability failover, **not replication**. The two databases
do not sync with each other. If the primary goes down and the API
switches to the fallback, writes made during that window exist only
in the fallback and the databases diverge. Read the failover runbook
below before relying on this.

Both databases need:

- PostgreSQL with the `postgis` and `pgcrypto` extensions available
  (migration `0001` creates them; enable PostGIS in the provider
  dashboard first if the provider requires it)
- the provider's **pooled** connection string (serverless instances
  open many short-lived connections; the pooler absorbs them, and the
  app also caps its own pool at 3 connections per instance)
- TLS with strict certificate verification: remote database
  connections always verify the server certificate. Append
  `sslmode=verify-full` to both pooled connection strings (with `?`
  or `&` as appropriate) so the requirement is explicit in the
  string itself. If verification fails against a pooler hostname, do
  not weaken it (no `sslmode=disable`, no unverified mode): use the
  provider's CA certificate for that endpoint, or a hostname whose
  certificate matches (for example the provider's direct host for
  migrations, keeping the pooled host for the app only if its
  certificate verifies), then re-check `/api/v1/health`

## Environment variables in Vercel

Project → Settings → Environment Variables, Production:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | primary Postgres pooled connection string |
| `DATABASE_URL_FALLBACK` | fallback Postgres pooled connection string (optional) |
| `JWT_SECRET` | random secret, minimum 32 characters |
| `TRUST_PROXY` | `true` (Vercel sits behind a proxy; needed for real client IPs and rate limiting) |
| `CORS_ORIGINS` | `https://part-timers.vercel.app` (add custom domains comma-separated) |

Optional, enable when the feature is switched on:

| Variable | Purpose |
| --- | --- |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp OTP sending (production fails closed without them) |
| `WHATSAPP_API_VERSION`, `WHATSAPP_OTP_TEMPLATE`, `WHATSAPP_OTP_TEMPLATE_LANG` | OTP template overrides; defaults exist |
| `WEBAUTHN_RP_ID`, `WEBAUTHN_RP_NAME`, `WEBAUTHN_ORIGINS` | Passkeys; production endpoints stay disabled until set |
| `TOTP_ENCRYPTION_KEY` | TOTP secret encryption |
| `IP_INTEL_URL`, `IP_INTEL_API_KEY` | VPN/proxy detection provider |

Never commit real values; this file lists names only.

## Run migrations on BOTH databases

From a local checkout, once per new database and after any new
migration lands — run the same command with each connection string:

```bash
cd services/api
npm install
DATABASE_URL="<primary connection string>" npm run migrate
DATABASE_URL="<fallback connection string>" npm run migrate
```

This applies `migrations/0001`–`0005` in order, including the
`pgcrypto` and `postgis` extensions. Re-running is safe: applied
migrations are recorded in `schema_migrations` and skipped. A
fallback database without current migrations will fail queries after
a switch, so never skip the second command.

## Deploy and verify

Merge to `main` (or redeploy from the Vercel dashboard after setting
env vars), then check:

```bash
curl https://part-timers.vercel.app/api/v1/health
# {"status":"ok","database":"primary","version":"v1"}

curl "https://part-timers.vercel.app/api/v1/jobs?limit=1"
```

Health `database` values: `primary` (normal), `fallback` (primary
unreachable, serving from the fallback — see runbook),
`not_configured` (`DATABASE_URL` missing), `unavailable` (neither
database reachable).

## Point the mobile app at it

Set the GitHub repository variable (Settings → Secrets and variables →
Actions → Variables):

```text
API_V2_URL = https://part-timers.vercel.app
```

Android CI passes it to release builds as
`--dart-define=API_V2_URL=...`; the app appends `/api/v1/...` paths
itself.

## Failover runbook

How switching works:

- If opening a connection to the primary fails, the API logs
  `primary database unreachable, switching to fallback database`,
  retries that query on the fallback, and stays on the fallback for
  the life of that serverless instance. New instances try the primary
  first again.
- A connection lost mid-query is never replayed (the write may have
  applied); only later queries switch.
- Query errors (bad input, constraint violations) never trigger a
  switch.
- There is **no automatic failback**.

If health reports `database: "fallback"`:

1. Check whether the primary is actually down (provider status,
   connection limits, paused free-tier database) or just unreachable
   from Vercel.
2. Remember writes are now landing only in the fallback. The longer
   this runs, the more the databases diverge.
3. When the primary is healthy again, reconcile before switching
   back. Options, in increasing complexity:
   - `pg_dump` the fallback and restore into the primary during a
     quiet window (simplest; brief write freeze or accept losing
     writes made during the copy).
   - Logical replication from fallback to primary until caught up,
     then cut over (no freeze, more setup; both providers must
     support it on the chosen plan).
4. Switching back is manual: after reconciliation, redeploy or
   restart the function (new instances start on the primary) and
   confirm health reports `database: "primary"`.
5. Re-run migrations on both databases if any landed during the
   incident.

## Notes

- Cold starts: the first request after idle loads the function and
  opens the database pool; expect it to be slower than warm requests.
- Rate limiting is in-memory per instance, so limits are approximate
  across concurrent instances.
- Free-tier hosted databases may pause when idle; a paused primary
  looks like an outage and triggers fallback. Check provider pause
  behaviour before launch.
- The legacy API and its ephemeral SQLite database have been deleted.
  Before merging that change, run migration `0006_offer_flow.sql`
  against every database the API can reach.
