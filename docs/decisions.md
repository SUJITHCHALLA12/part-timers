# Decisions

## Repository structure

- The legacy nested app under `part-timers-server/part-timers/` was moved to `services/api/` (server, package files and API README) and `apps/web/` (web UI), removing the nested `part-timers-server/part-timers` path.
- Application code was kept unchanged except for the static-files path in `services/api/server.js`, which now serves `../../apps/web` so the existing web UI is still served by the API.
- `infra/docker-compose.yml` is a placeholder until containerised local development is introduced.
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
