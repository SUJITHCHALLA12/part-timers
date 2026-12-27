# Phase 0 — Monorepo setup and cleanup


Issues: #2 (setup), #9 (duplicate web), #10 (mobile stub labelling).
Status: ~70%, in progress (27 Dec 2026). Related issues: #6 (tests/CI).
Depends on: nothing. Blocks: every later phase.

## Goal

One clean, honest monorepo a new contributor or coding agent can run,
test and trust — before any v2 feature work.

## Scope in

- ~~Remove the stale repo-root `/web` duplicate~~ — done; `apps/web` is
  the only web client.
- Mobile README must describe screens honestly (partial, placeholders
  labelled) until Phase 4 wires it to the v2 API.
- Pin tool versions (Node LTS, Flutter stable) in version files and
  document them; one package manager per JS workspace, lockfiles committed.
- Root scripts/README: install, run API, run web, run mobile, lint, test.
- Lint/format config for JS/TS and Dart; editorconfig; `.gitignore` covers
  `.env`, build output, local databases.
- Automated tests exist and run in CI on every PR (API smoke tests at
  minimum: health, public open-jobs has no phone fields, auth-required
  routes reject guests). CI also runs lint and typecheck where present.
- `infra/` local Postgres + PostGIS via compose for Phase 1, with a
  documented one-command start and seed/reset.
- `.env.example` files with placeholder names only, no real values.

## Scope out

New features, TypeScript migration (Phase 1), auth changes (Phase 2),
web redesign, payments.

## Deliverables

Clean tree, CI green on `main`, contributor quickstart verified from a
fresh clone, #9 and #10 closed with evidence.

## Acceptance criteria

- [ ] Fresh clone: documented commands install and boot API + web.
- [x] No `/web` at repo root; no broken references to it.
- [x] Mobile state labelled honestly in its README (partial screens,
      placeholders named); nobody can mistake it for a finished app.
- [ ] CI runs lint + tests on PRs and passes on `main`.
- [ ] No secrets or real phone numbers anywhere in the repo.

## Risks

Tooling churn eating product time — timebox this phase. CI workflow
files need workflows permission to land via the GitHub integration
(see backlog.md).
