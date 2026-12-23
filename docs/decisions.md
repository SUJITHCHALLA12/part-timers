# Decisions

## Repository structure

- The legacy nested app under `part-timers-server/part-timers/` was moved to `services/api/` (server, package files and API README) and `apps/web/` (web UI), removing the nested `part-timers-server/part-timers` path.
- Application code was kept unchanged except for the static-files path in `services/api/server.js`, which now serves `../../apps/web` so the existing web UI is still served by the API.
- `infra/docker-compose.yml` is a placeholder until containerised local development is introduced.
- Environment variables are documented in `services/api/.env.example`, next to the API that reads them.
