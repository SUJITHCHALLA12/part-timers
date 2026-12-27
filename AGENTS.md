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

## 2. Current status (verified on `main`, 27 Dec 2026 — do not overstate)

- Legacy API (`services/api/server.js`): Node/Express JavaScript, SQLite
  (better-sqlite3), WhatsApp OTP, serves production via Vercel serverless.
  DB is ephemeral on serverless; hosted Postgres is still pending.
- Web (`apps/web`): React + Vite landing and `account.html` signed-in app
  (PR #17, account fix PR #18). NOT frozen. Website iteration with full
  pre/post-login dashboards is pending owner approval; testimonials are
  placeholder.
- Mobile (`apps/mobile`): Flutter screens wired to the legacy API
  (PR #16, API default fix PR #18): 5-tab shell, jobs, apply, applications,
  profile, post-a-job, phone/WhatsApp OTP login, secure token storage.
  Earnings, offers and messages are placeholders (no API); nearby jobs are
  not location-filtered yet. Signed APK/AAB workflow exists.
- v2 API (`services/api/src/`): TypeScript Express + PostgreSQL/PostGIS
  foundation (PR #19) — health and guest jobs only, NOT production-wired.
  Auth (Phase 2) and core domain (Phase 3) are not built on v2 yet.
- Tests: Jest API unit tests, Flutter boot test. PostGIS integration tests
  need `TEST_DATABASE_URL` and a CI run (CI workflow in this PR).
- Actual mobile stack: `http`, `flutter_secure_storage`,
  `connectivity_plus`, ad-hoc navigation. Riverpod/dio/go_router in
  section 10 are a Phase 4 migration decision, not current code.

Rule: state what is built, stubbed and planned separately. Never invent
users, metrics, features, versions or prices.

## 3. Pinned decisions (change only via a decision record in `docs/`)

| Layer | Choice |
|---|---|
| Mobile | Flutter (stable), Android first, Play Store target |
| Web | React + Vite (PR #17); dashboard iteration pending approval |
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

- `apps/mobile` — Flutter app (`lib/screens`, `lib/services`, `lib/data`, `lib/widgets`)
- `apps/web` — website client (canonical; no root-level copy)
- `services/api` — legacy JS API (`server.js`) + v2 TypeScript API (`src/`)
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

Epic: issue #1. Phases: #2 (0), #3 (1), #4 (2), #5 (3), #6 (4), #7 (5),
#8 (6). Read `docs/implementation/README.md`, then your phase doc, then code.
## 10. Technical conventions (pinned; carry over from earlier AGENTS.md)

- Versions: Node 20 LTS, PostgreSQL 16 + PostGIS, Flutter stable.
  Mobile today: `http`, `flutter_secure_storage`, `connectivity_plus`,
  ad-hoc navigation. Riverpod/dio/go_router/geolocator are a Phase 4
  migration decision, not current code. API validation: Zod; tests:
  Jest (API), flutter test (mobile). New dependencies need PR justification.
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
