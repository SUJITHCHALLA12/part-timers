# Part-Timers — implementation plan

Location-first part-time jobs for India: a Play Store Android app (Flutter)
and a website on one Node/Express API with PostgreSQL + PostGIS, WhatsApp
OTP sign-in, FCM notifications, and Razorpay only after hiring is proven.

This folder is the source of truth. `AGENTS.md` holds the working rules;
each phase doc below is self-contained enough to execute from its issue.

| Phase | Doc | Issue | Outcome |
|---|---|---|---|
| 0 | [phase-0-monorepo.md](phase-0-monorepo.md) | #2, #9, #10 | Clean monorepo, tooling, tests, CI |
| 1 | [phase-1-backend.md](phase-1-backend.md) | #3 | TypeScript API + Postgres/PostGIS |
| 2 | [phase-2-auth.md](phase-2-auth.md) | #4 | WhatsApp OTP + JWT sessions |
| 3 | [phase-3-core-domain.md](phase-3-core-domain.md) | #5 | Users, jobs, applications, hiring |
| 4 | [phase-4-flutter-worker.md](phase-4-flutter-worker.md) | #6 | Worker app: nearby feed, apply |
| 5 | [phase-5-employer.md](phase-5-employer.md) | #7 | Employer post/review/hire/rate |
| 6 | [phase-6-launch.md](phase-6-launch.md) | #8 | FCM, ratings polish, Play Store |

Epic: issue #1. Phases are sequential; do not start a phase whose
dependencies are unmerged. One branch and one small PR per change.

## Reality check (Dec 2026)

Built: legacy JS/SQLite API with WhatsApp OTP module and a public open-jobs
endpoint; vanilla web landing with search, categories, featured jobs and an
OTP modal (PR #11, manual testing only). Stub: Flutter app screens, not
wired to any API. Planned: everything in Phases 1-6. Broken/conflicting:
duplicate web copy at repo-root `/web` (#9), mobile stub presented like an
app (#10), older docs naming Firebase/Twilio OTP (superseded: WhatsApp
only), no automated tests, SQLite cannot do radius search at scale.
Restructure = Phase 0 cleanup first, freeze web features, rebuild the
backend properly in Phase 1 instead of patching the MVP, and keep the MVP
running until the v2 API can replace it behind the same routes.

Biggest product risk is not code: a location marketplace needs density.
Launch in one city/area, seed employers before workers, and measure
filled shifts per area — not downloads. (Recommendation, not a metric.)

## Architecture

```text
Flutter app (Android first) --\
                               >-- HTTPS /api/v1 --> Express API (TypeScript)
Website (apps/web) ----------/                            |
                                              PostgreSQL + PostGIS
                                              WhatsApp Cloud API (OTP)
                                              FCM (Phase 6), Razorpay (later)
```

- One API, versioned `/api/v1`, Zod-validated inputs, error shape
  `{ error: { code, message } }`, auth/role middleware, cursor pagination.
- Stateless API; JWT access tokens with rotating refresh tokens (Phase 2).
- Migrations are numbered SQL files; never edit an applied migration.
- Environments: local (compose Postgres/PostGIS), staging, production.
  Secrets only via env vars; production fails closed without OTP config.
- Observability from Phase 1: structured logs (never phone/OTP), request
  IDs, health endpoint, error tracking before public launch.
- Deliberately not yet: payments, chat, bidding, portfolios, iOS,
  microservices, recommendation ML. Add only on proven need.

## Data model (core entities)

`users` (phone, role worker/employer/both, name, area, `geography(Point)`,
rating summary), `jobs` (employer, title, category, pay amount + period,
starts/ends, location `geography(Point,4326)`, status), `applications`
(job, worker, status applied/shortlisted/hired/rejected/withdrawn),
`ratings` (from, to, job, score, comment), `otp_challenges` (phone hash,
code hash, expiry, attempts), `refresh_tokens`, `devices` (FCM tokens,
Phase 6). Money in paise (integer), timestamps UTC, IDs UUID.

Nearby search: GiST index on job location; `ST_DWithin` for radius,
`ST_Distance` for ordering/display. Show approximate distance/area to
guests and applicants; exact address and phone only after a confirmed
hire, only to the two parties.

## Interface opinions

- Worker app: nearby feed is home. Each card shows distance, pay, timing,
  category and employer rating without opening it. Apply in two taps.
  Filters are chips (distance, category, today/this week), not a form.
  Design for low-end Android, slow networks, large tap targets, and
  Hindi/regional languages from the start (no hard-coded strings).
- Employer: posting a job takes under two minutes (category, pay, time,
  place, headcount); applicant list sorts by distance/rating/availability
  with one-tap shortlist/hire. Same app, role switch — not a second app.
- Website: discovery and trust. Guest browsing with search/categories/
  featured jobs (as in PR #11); sign in only to act. No sign-up wall.
  Freeze features until Phase 6 decides keep vs rebuild.
- API: predictable REST, snake_case fields, ISO-8601 UTC times, money in
  paise, stable error codes clients can map to localised messages.
- Every screen ships loading, empty and error states. Empty nearby feed
  must offer widening radius / notify-me, never a dead end.

## Decisions (recommended defaults; record changes in docs/)

1. One app with worker/employer role switch — yes.
2. Web frozen until Phase 6 — yes; bug/privacy fixes only.
3. Replace SQLite MVP in Phase 1, keep routes compatible where sane — yes.
4. Launch geography: one city/area first (owner to choose which).
5. OTP provider: Meta WhatsApp Cloud API direct; no Twilio/Firebase Auth.
6. Payments deferred until hiring flow is proven; Razorpay when added.

Open questions for the owner: launch city, employer verification level at
launch, who pays (commission vs subscription — later), support/ops owner
for disputes and no-shows, Play Store developer account readiness.
