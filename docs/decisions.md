# Decisions

## Repository structure

- The legacy nested app under `part-timers-server/part-timers/` was moved to `services/api/` (server, package files and API README) and `apps/web/` (web UI), removing the nested `part-timers-server/part-timers` path.
- Application code was kept unchanged except for the static-files path in `services/api/server.js`, which now serves `../../apps/web` so the existing web UI is still served by the API.
- `infra/docker-compose.yml` provides local PostgreSQL 16 + PostGIS for the v2 API (Phase 1, PR #19).
- Environment variables are documented in `services/api/.env.example`, next to the API that reads them.

## 27 Dec 2026 (PRs #16-#19)

- D1: React + Vite web replaces the vanilla client (PR #17, fix PR #18);
  web is not frozen. Full dashboard iteration pending owner approval.
- D2: Mobile wired to the legacy API first (PR #16/#18); v2 cutover later,
  after Phase 2/3 reach parity.
- D3: Phone reveal timing — legacy reveals before hire, plan says after
  confirmed hire. OWNER DECISION PENDING; privacy rule in AGENTS.md s7
  (after hire) stands until changed here.
- D4: Hosted Postgres provider/budget — OWNER DECISION PENDING.
- D5: One app with role switch; launch city — OWNER DECISION PENDING.

## 2026-12-27 — status and decision updates

- Web: the "vanilla client, freeze features until Phase 6" decision is
  superseded. `apps/web` is a Vite + React site (PR #17, merged
  27 Dec 2026), live on Vercel against the legacy API. Fiverr/Upwork are
  UI pattern references for pre-login marketplace and post-login
  dashboard flows only; positioning stays location-first, in-person,
  no bidding/portfolios (AGENTS.md section 1 unchanged).
- Mobile: screens merged in PR #16 are partial (legacy-API wiring plus
  labelled placeholders), not stubs-only and not finished.
- Backend: Phase 1 v2 API merged in PR #19 alongside the legacy MVP.
  Legacy keeps serving production until a separate cutover PR proves
  parity. Phase 1 finish (CI/PostGIS proof, production wiring) and
  Phase 2 auth are in progress.
- Issue numbering: GitHub issues #1-#10 are topic issues. Earlier docs
  that mapped phases to issue numbers #1-#10 were wrong and are
  corrected in this pass; phase docs now cite the real topic issues.
- Node: root `package.json` pins Node 22.x for Vercel; API engines
  allow >=20. AGENTS.md "Node 20 LTS" is a minimum, not the deploy pin.

## 2026-12-27 — Local database hardening

- Kept the local database on PostGIS 16-3.4 to match the API integration-test image, bound its published port to localhost, and made local connection settings configurable. Added a health-check start period and setup/cleanup instructions. These defaults are development-only; production database configuration remains deployment-managed.

## 2026-12-27 — Payments and premium (plan only)

- Owner: no cash option; job money flows in-app; commission 10% total split 5% client + 5% worker (3% dropped: fees
  left ~₹4/₹1,000; incl./plus GST and floor pending, see plan).
- Premium Pro plans for worker and employer, monthly/annual, plus
  AdMob for free tier. Play Store pays nothing for installs/users.
- Full plan: docs/payments-premium-plan.md. Provider choice
  (Cashfree Easy Split subject to written approval vs Razorpay Route)
  is NOT decided; AGENTS.md pin stands until written terms verified.
