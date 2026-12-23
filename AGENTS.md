# AGENTS.md — Part-Timers

Instructions for AI coding agents and human contributors working in this repository.
Read this fully before making changes.

## 1. What this product is
Part-Timers is a location-first platform for part-time, same-day, and short-term jobs in India.
Workers see jobs ranked by distance from where they are. Employers post jobs at a physical location.
It is NOT a remote freelancing marketplace. Distance and location are core product concepts,
so treat them as first-class in every feature.

## 2. Current status
- Legacy MVP (Node + SQLite + vanilla JS, console OTP) is kept for reference under /legacy. Do not extend it.
- v2 (this structure) is in Phase 0: foundation and starter skeleton only.
- Do NOT build the full app unless the task explicitly says so. Prefer working thin slices.

## 3. Stack (pinned decisions — do not swap without a decision record)
| Layer | Choice |
|---|---|
| Mobile | Flutter (stable), Riverpod, dio, Google Maps Flutter, Geolocator |
| API | Node.js 20 LTS, Express, TypeScript, Zod, pg (node-postgres), jsonwebtoken |
| DB | PostgreSQL 16 + PostGIS |
| Tests | Jest + supertest (API); flutter_test (mobile) |
| Push | Firebase Cloud Messaging (later) |
| OTP | Provider interface. Dev = console. Prod = WhatsApp Business API (later) |
| Payments | Razorpay + UPI (later, interface only for now) |
| Target | Android first, Google Play Store |

Adding a dependency requires a one-line justification in the PR description.

## 4. Repository layout
- `apps/mobile` — Flutter app (feature-first folders under lib/features)
- `services/api` — Express API (modules under src/modules, one folder per domain)
- `services/api/migrations` — plain numbered SQL files. Never edit an applied migration. Add a new one.
- `infra` — docker-compose for local Postgres/PostGIS
- `docs` — decisions (decisions.md), setup, architecture notes

## 5. Conventions

### General
- Small, focused PRs. One concern per PR.
- Conventional commits: `feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`.
- No dead code, no commented-out code, no TODO without an owner tag or phase number, e.g. `TODO(phase-3): ...`.
- Prefer boring, explicit code over clever abstractions.

### API (services/api)
- All routes are versioned under `/api/v1`.
- Validate every input with Zod at the route boundary. Never trust `req.body` or `req.query`.
- Error shape is always `{ "error": { "code": "SNAKE_CASE", "message": "..." } }`.
- Use `next(err)` for unexpected errors. Never leak stack traces to clients.
- Authorization is enforced in middleware (`auth`, `requireRole`), never inside handlers alone.
- Database access goes through repo files (`*.repo.ts`). Route handlers do not write raw SQL.
- Use parameterized queries only. String-concatenated SQL is a blocking review failure.

### Geo (non-negotiable)
- Store locations as `geography(Point, 4326)`.
- Compute distance and radius in SQL with `ST_Distance` and `ST_DWithin`. Never compute distance in JS.
- Coordinate order in PostGIS is `(lng, lat)`. Double-check every `ST_MakePoint` call.
- Reject `(0,0)` as an unset location.
- Radius limits: worker search radius 1–50 km. Default 10 km.

### Money
- Store all currency as integer paise (`pay_paise`). No floats. No `NUMERIC` math in JS.
- Display formatting (₹ and lakh/crore grouping) happens only in the client.

### Auth and OTP
- Phone numbers are E.164 (`+91XXXXXXXXXX`). Normalize on input. Reject anything else.
- OTP codes are stored as HMAC hashes. Never store plaintext.
- OTP expiry 5 minutes. Max 5 verify attempts per request.
- The console OTP provider must throw unless `NODE_ENV=development`.
- Never log OTP codes, JWTs, or full phone numbers in production logs. Mask phones as `+91******1234`.
- JWT in mobile is stored in `flutter_secure_storage`, not SharedPreferences.

### Mobile (apps/mobile)
- Feature-first folders: `lib/features/<feature>/` with screens, widgets, and providers together.
- Shared code only in `lib/core`.
- All network calls go through `ApiClient`. Map errors to a single `ApiError` type.
- No business logic in widgets. Put it in providers or services.
- Handle loading, empty, and error states on every screen that fetches data.
- Respect location permission flows: explain first, then request, and handle "denied forever".

### Testing
- Every new API route has at least one happy-path test and one authorization test.
- Geo logic (`nearby` queries) has an ordering test with known fixtures.
- Mobile: at least a boot test; add widget tests for new screens with logic.
- Tests must run against a real Postgres/PostGIS container, not mocks, for DB code.

### Security and privacy
- Never commit secrets. Use `.env` locally and `.env.example` for shape only.
- Do not collect Aadhaar, PAN, bank details, or precise location history in MVP.
- Precise worker location is used only for search. Store the last known location, not a trail.
- Any personal data field must be listed in `docs/data-inventory.md` when added.

## 6. Workflow for agents
1. Read this file and the relevant `docs/` notes before coding.
2. State the task in one sentence and the files you expect to change.
3. Make the smallest change that satisfies the task.
4. Run tests: `npm test` in `services/api`, `flutter test` in `apps/mobile`. Report results.
5. If you add a migration, also run the migration runner on a clean DB and confirm it applies.
6. If a decision was made that was not in this file, append it to `docs/decisions.md` with date and rationale.
7. Summarize what changed, what is stubbed, and any open questions. Do not invent requirements.

## 7. Definition of done
- Builds and runs locally via `infra/docker-compose.yml` plus documented commands.
- Tests pass. New behavior has tests.
- No secrets in diff. No console OTP leakage outside development.
- Migrations are additive and numbered.
- README or docs updated if setup or behavior changed.

## 8. Out of scope for now (do not build)
- Payments and payouts (Phase 3). Interface stubs only.
- Real WhatsApp OTP sending (Phase 2). Provider interface only.
- Push notifications sending (Phase 2). Token storage schema is fine.
- Chat between worker and employer.
- Ratings and reviews.
- Admin web panel.
- iOS build.
- Any remote or freelance-style job types.

## 9. Ask before proceeding if
- A change alters the location model, money model, or auth model.
- A new third-party service is needed.
- A migration would drop or rewrite data.
- The request conflicts with this file.
