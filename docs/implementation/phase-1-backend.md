# Phase 1 — Backend foundation

Status 27 Dec 2026: code merged PR #19; acceptance pending CI PostGIS green + audit.

Status: ~85%, merged in PR #19 (`3e5b622`, 27 Dec 2026); finishing
(CI/PostGIS proof, production wiring) in progress. Related issues:
#4 (profiles/nearby search), #6 (tests/CI). Depends on: Phase 0.
Blocks: Phases 2-6.

## Goal

Replace the legacy JS/SQLite MVP with a TypeScript Express API on
PostgreSQL + PostGIS that web and mobile can both build on safely.

## Scope in

- TypeScript (strict) Express app, one module per domain, config from env
  vars validated at boot (fail fast on missing secrets).
- PostgreSQL + PostGIS; numbered SQL migrations in
  `services/api/migrations`, applied by a documented command; never edit
  an applied migration. Seed script for local dev only.
- Core tables from the overview data model that later phases need
  (`users`, `jobs` with `geography(Point,4326)` + GiST index at minimum).
- `/api/v1` routing, Zod validation at the boundary, standard error shape
  `{ error: { code, message } }`, request IDs, structured logs with no
  phone/OTP/PII, helmet/CORS/rate-limit basics.
- Health endpoint; guest open-jobs endpoint equivalent to the MVP one
  (no phone fields, approximate distance only) so the web landing keeps
  working against v2.
- Integration tests against a real Postgres/PostGIS (test container or CI
  service): migrations apply cleanly, nearby query returns jobs inside
  radius ordered by distance and excludes jobs outside it.
- Nearby search: `ST_DWithin` for radius, `ST_Distance` for ordering;
  cursor pagination with capped page size.

## Scope out

OTP/auth flows (Phase 2), applications/hiring (Phase 3), mobile UI,
payments, notifications. Do not delete the legacy MVP until v2 passes
the same smoke checks; cut over in its own PR.

## Acceptance criteria

- [ ] Fresh setup: compose up, migrate, seed, API boots, health OK.
- [ ] Guest open-jobs returns seeded jobs with distance, no phone/PII.
- [ ] Nearby query proven by tests (inside/outside radius, ordering).
- [x] Invalid input returns the standard error shape, never a stack trace.
      (Unit tests pass locally; guest field-safety covered there too.)
- [ ] CI green: lint, typecheck, tests.

## Risks

Migration/cutover downtime (keep MVP until parity); PostGIS queries
without the GiST index (assert index exists in a migration test);
scope creep into Phase 3 domain logic.
