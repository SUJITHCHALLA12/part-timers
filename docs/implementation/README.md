# Part-Timers — implementation plan

Location-first part-time jobs for India: a Play Store Android app (Flutter)
and a website on one Node/Express API with PostgreSQL + PostGIS, WhatsApp
OTP sign-in, FCM notifications, and payments only after hiring is proven
(plan: [../payments-premium-plan.md](../payments-premium-plan.md)).

This folder is the source of truth. `AGENTS.md` holds the working rules;
each phase doc below is self-contained enough to execute from its issue.

| Phase | Doc | Status (29 Dec 2026) | Evidence | Outcome |
|---|---|---|---|---|
| 0 | [phase-0-monorepo.md](phase-0-monorepo.md) | mostly done | monorepo, PostGIS compose, Android/static workflows, API tests; PostGIS integration still needs a test database in CI | Clean monorepo, tooling, tests, CI |
| 1 | [phase-1-backend.md](phase-1-backend.md) | merged, live | PR #19; v2 deployed (#43-#45) with primary/fallback Postgres, migrations 0001-0007 | TypeScript API + Postgres/PostGIS |
| 2 | [phase-2-auth.md](phase-2-auth.md) | merged; owner setup pending | PR #22 OTP/JWT, #34 passkeys/TOTP, #47 atomic OTP/refresh race fixes; real-send setup remains an owner step | WhatsApp OTP + JWT sessions |
| 3 | [phase-3-core-domain.md](phase-3-core-domain.md) | in progress | applications, employer posting/review, offer/accept hiring (#54) merged; completion/no-show and ratings remain; profiles v1 merged (#55) | Users, jobs, applications, hiring |
| 4 | [phase-4-flutter-worker.md](phase-4-flutter-worker.md) | partial | guest feed, OTP, profile, apply/history, accepted-offer contact merged; saved-jobs backend and location/distance filters remain | Worker app: nearby feed, apply |
| 5 | [phase-5-employer.md](phase-5-employer.md) | partial | post-a-job (#46), web dashboards (#48), mobile employer dashboard/applicants (#49), offer/accept (#54); edit/repost, completion and ratings remain | Employer post/review/hire/rate |
| 6 | [phase-6-launch.md](phase-6-launch.md) | early | Android APK workflow, SEO (#51-#53); in-app notifications, account deletion, FCM and Play Store remain | FCM, ratings polish, Play Store |

Overall: roughly **55%** of the phase plan, weighted by phase size.
Percentages are honest estimates from merged code, not metrics.
Fixes and blockers: [backlog.md](backlog.md). GitHub issues #1-#10 are
topic issues (landing, OTP, applications, profiles/search, security,
tests/CI, Play policy, fake-job safety, location privacy, offline/
a11y/i18n), not phase issues; phase docs cite the relevant ones.

## Reality check (29 Dec 2026)

Built and merged through #55: v2 TypeScript API live with
primary/fallback PostgreSQL/PostGIS, OTP/JWT auth with atomic race
fixes, passkeys/TOTP, worker applications, employer posting/review,
offer/accept hiring (contact only after an accepted offer; legacy API
deleted), progressive profiles + report/block (#55, migration 0007),
web landing + worker/employer dashboards + SEO, and the Flutter
worker/employer flows above. Still missing: job
completion/no-show and ratings, employer edit/repost, saved-jobs
backend (local stub today), in-app notifications, messaging/earnings
backends, account deletion, real WhatsApp OTP send (owner setup),
FCM and Play Store launch. Known gaps are tracked in
[backlog.md](backlog.md).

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
  featured jobs (React, PR #17); sign in only to act. No sign-up wall.
  Dashboards merged (#48); messaging/notifications/earnings still unavailable and labelled.
- API: predictable REST, snake_case fields, ISO-8601 UTC times, money in
  paise, stable error codes clients can map to localised messages.
- Every screen ships loading, empty and error states. Empty nearby feed
  must offer widening radius / notify-me, never a dead end.

## Decisions (recommended defaults; record changes in docs/)

1. One app with worker/employer role switch — yes.
2. Web rebuilt in React (PR #17); dashboards merged (#48).
3. Replace SQLite MVP in Phase 1, keep routes compatible where sane — yes.
4. Launch geography: one city/area first (owner to choose which).
5. OTP provider: Meta WhatsApp Cloud API direct; no Twilio/Firebase Auth.
6. Payments deferred until hiring flow is proven; Razorpay when added.

Open questions for the owner: launch city, employer verification level at
launch, who pays (commission vs subscription — later), support/ops owner
for disputes and no-shows, Play Store developer account readiness.
