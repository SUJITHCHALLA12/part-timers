# AGENTS.md — Part-Timers

Instructions for coding agents and human contributors. Read this fully before
changing anything, then read the phase doc for the issue you are working on
(`docs/implementation/`).

## 1. What this product is

Part-Timers is a location-first platform for part-time, in-person jobs in
India. Workers (students, homemakers, anyone seeking flexible income) find
nearby work that fits their schedule. Employers (individuals and local
businesses — shops, cafes, offices, events, households) post short shifts or
recurring help and reach workers nearby. Matching is by proximity,
availability and reliability (ratings, completed jobs).

It is NOT a remote freelancing marketplace (not Upwork/Fiverr): no global
gigs, no bidding, no portfolios. If a person must physically be there,
Part-Timers is for it. Distance and location are first-class in every feature.

Target: a scalable Google Play Store Android app (Flutter, Android first)
plus a website, sharing one backend API.

## 2. Current status (verified on `main`, 31 Dec 2026 — do not overstate)

- `services/api` — v2 TypeScript/Express API only; the legacy JS/SQLite
  API is deleted (#54) and non-v1 `/api/*` returns 404. V2 has PostGIS
  guest job search with filters and cursor paging (#83), category-label
  normalisation (#59, #89), WhatsApp OTP + rotating JWT sessions with
  atomic race fixes (#47), passkeys/TOTP (#34), worker applications,
  employer job posting/review/edit/repost (#58), offer/accept hiring
  with contact reveal only after an accepted offer (#54),
  completion/no-show outcomes and ratings (#57), saved jobs (#63),
  in-app notifications (#64), account deletion (#62), profile photo
  (#65), payment details with masked storage (#67, #68, #69),
  hired-pair messaging (#77), worker earnings from completed jobs
  (#78), consent versioning (#86), admin report review (#87) and
  certificate badges (#88). API checks run in CI (#75).
- Migrations on `main`: 0001-0012 and 0014-0017 (0014 messaging,
  0015 consent, 0016 report review, 0017 certificates). Migrations
  0013-0017 are applied and recorded on both databases
  (primary + fallback); 0013 itself is not on `main` yet — it ships
  with the held job-post v2 PR #76 (shift time, pay timing, contact
  filter), which also needs client form fields before it merges.
  Database runs as primary/fallback PostgreSQL via `DATABASE_URL` /
  `DATABASE_URL_FALLBACK`; public surfaces use that generic wording
  only. Real WhatsApp OTP send still needs owner setup (token,
  payment, test recipient); see `docs/implementation/backlog.md`.
- Open PRs at this status date — not merged, do not describe as
  shipped: frontend wiring #72 (map/GPS picker), #73 (web saved
  jobs/notifications/ratings/edit-repost/deletion), #74 (same for
  mobile), #84 and #90 (location toggle; #90 states it supersedes
  #84), held #76 above, #93 push device-token backend (migration
  0018) and #94 category-label backfill (migration 0019). #93/#94
  merge only after 0018/0019 are applied and recorded on both
  databases and confirmed; 0018/0019 are reserved by those PRs, so
  check open PRs before numbering a new migration.
- `apps/web` — Vite + React website, live. Landing, worker/employer
  dashboards (#48), SEO (#51-#53, #70, #71) and category slider (#85)
  merged. Backend features above are not all wired into the web UI
  yet; that wiring is open in #73 (and location in #72/#84/#90).
- `apps/mobile` — Flutter app on the v2 API: guest feed, OTP, profile,
  apply/history/withdraw, post-a-job (#46), employer dashboard/my-jobs/
  applicants (#49), accepted-offer contact (#54), profile photo (#65),
  back navigation (#66), starting-screen/empty-state fixes (#81).
  Saved jobs/notifications/ratings/edit-repost/deletion wiring is
  open in #74, not merged; messages and earnings screens are not yet
  wired to the merged #77/#78 backends. `API_V2_URL` must be supplied
  at build/run time. Never describe the app as complete or local
  actions as persisted.
- Profiles v1 (#55, migration 0007) plus the profile/job data design
  (#61) merged: progressive worker/employer profiles, availability,
  report/block, coarse public location bands (#60).
- API Jest tests include PostGIS integration cases that require a real
  database via `TEST_DATABASE_URL`; they skip without one.
  `infra/docker-compose.yml` provides local PostgreSQL/PostGIS.
- `apps/web` is the canonical website; the former root `/web` duplicate
  is gone.

Rule: state what is built, stubbed and planned separately. Never invent
users, metrics, features, versions or prices.

## 3. Pinned decisions (change only via a decision record in `docs/`)

| Layer | Choice |
|---|---|
| Mobile | Flutter (stable), Android first, Play Store target |
| Web | Vite + React (`apps/web`, PR #17); Fiverr/Upwork-style pre/post-login patterns, location-first positioning unchanged |
| API | Node.js + Express; TypeScript from Phase 1 |
| Database | PostgreSQL + PostGIS (nearby/radius search) from Phase 1 |
| Auth | WhatsApp OTP via Meta WhatsApp Cloud API; JWT sessions |
| Push | Firebase Cloud Messaging (Phase 6) |
| Payments | Razorpay later, only after the hiring flow is proven |

OTP rules: no Twilio, no Firebase Auth/Firestore for OTP, no SMS OTP
(cost at scale). Template `part_timers_otp` (copy-code button); env vars
`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION`,
`WHATSAPP_OTP_TEMPLATE`, `WHATSAPP_OTP_TEMPLATE_LANG`. Dev without config may
print OTPs to the server console; production must fail closed, never fall
back to console. WhatsApp authentication messages are charged per message
in India — rate-limit and cap OTP sends per number/IP.

## 4. Repository layout

- `apps/mobile` — Flutter app; current feature screens/providers live under `lib/features`, with older screen files still present
- `apps/web` — website client (canonical; no root-level copy)
- `services/api` — v2 TypeScript API (`src/`); the legacy JS API is deleted
- `services/api/migrations` — numbered SQL files; never edit an applied
  migration, add a new one
- `infra` — local/dev infrastructure (e.g. Postgres/PostGIS compose)
- `docs/implementation` — phase-wise implementation plan (source of truth)

## 5. Working rules

- One branch per PR, small and focused, against `main`. One concern per PR.
- Conventional commits: `feat:`, `fix:`, `chore:`, `docs:`, `test:`,
  `refactor:`. Short, plain commit messages.
- Test before pushing and before merging. A PR merges only after its change
  has been checked. Add tests with the feature once a suite exists
  (Phase 0/1); until then state exactly what you verified manually.
- Prefer working thin slices over building the whole app at once. Do not
  build beyond the phase/issue you were asked for.
- No dead code, no commented-out code, no TODO without an owner or phase
  tag, e.g. `TODO(phase-3)`.
- Adding a dependency needs a one-line justification in the PR description.
- Never commit `.env` files, tokens, keys or real phone numbers.

## 6. API conventions

- Routes versioned under `/api/v1`. Validate every input at the boundary
  (Zod once TypeScript lands); never trust `req.body`/`req.query`.
- Error shape: `{ "error": { "code": "SNAKE_CASE", "message": "..." } }`.
  Never leak stack traces or internal details to clients.
- Auth and role checks in middleware, not only inside handlers.
- Parameterised queries only. Cursor pagination for feeds; cap page sizes.
- Guest browsing must never expose phone numbers or exact home addresses;
  show approximate distance/area until a hire is confirmed.

## 7. Privacy and safety (non-negotiable)

- Phone numbers are PII: never log them, never return another user's phone
  in an API response, reveal contact details only after a confirmed hire
  and only to the two parties.
- Never log OTPs in production. Hash OTPs at rest, expire them quickly,
  limit attempts, rate-limit auth endpoints.
- Location: collect the minimum precision needed; nearby search uses
  radius/area, not public exact coordinates of workers.
- Validate and escape all user content rendered in web/mobile (XSS-safe).

## 8. Interface principles

- Worker mobile first: nearby jobs feed is the home screen; distance, pay,
  timing and category visible without opening a job; apply in two taps;
  works on low-end Android and slow networks; large tap targets; Hindi and
  regional-language readiness (no hard-coded strings in new UI).
- Employer flows optimise for posting a job in under two minutes and
  reviewing applicants at a glance (distance, rating, availability).
- Website is for discovery and trust: guest browsing, clear categories,
  sign-in only when acting (apply/post), no forced sign-up wall.
- Empty, loading and error states are part of every screen, not extras.

## 9. Where to start

GitHub issues #1-#10 are topic issues, not phase issues (an earlier
draft of these docs numbered phases as issues — that was wrong).
Actual open issues: #1 landing page, #2 WhatsApp OTP, #3 applications
flow, #4 profiles/nearby search, #5 security hardening, #6 tests/CI,
#7 Play policy, #8 fake-job safety, #9 location privacy, #10 offline/
accessibility/i18n. Read `docs/implementation/README.md` for phase
status, then your phase doc, then code.
## 10. Technical conventions (pinned; carry over from earlier AGENTS.md)

- Versions: Node 20 LTS, PostgreSQL 16 + PostGIS, Flutter stable.
  Mobile uses Riverpod, Dio, go_router and flutter_secure_storage; nearby
  GPS and Google Maps integration remain future work. API validation: Zod;
  tests: Jest (API), flutter test (mobile). New dependencies need PR justification.
- Geography: locations are `geography(Point,4326)` with a GiST index;
  nearby search uses `ST_DWithin`, ordering `ST_Distance`; distances
  returned in metres and rounded before display.
- Money: integer paise everywhere; never floats. Timestamps: UTC in the
  database and API, formatted in the client's timezone for display.
- IDs: UUID. Soft-delete user-facing records where history matters
  (jobs, applications); never hard-delete rows other records reference.
- Env vars: `DATABASE_URL`, `JWT_SECRET`, the `WHATSAPP_*` set in
  section 3, `FCM_*` from Phase 6. `.env.example` lists names only.
- Testing: every API route gets tests for happy path, validation
  failure and authorisation failure; geo queries get inside/outside
  radius tests; OTP gets expiry/attempt/rate-limit tests.
