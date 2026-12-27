# Phase 0 — Monorepo setup and cleanup

Status 27 Dec 2026: mostly done; CI workflow added in docs-ci PR, fresh-clone check pending.

Issues: #2 (setup), #9 (duplicate web), #10 (mobile stub labelling).
Depends on: nothing. Blocks: every later phase.

## Goal

One clean, honest monorepo a new contributor or coding agent can run,
test and trust — before any v2 feature work.

## Scope in

- Remove the stale repo-root `/web` duplicate (#9); `apps/web` is the only
  web client. Verify nothing links to the removed copy.
- Mark `apps/mobile` clearly as a scaffold in its README (#10) until
  Phase 4 wires it to the API; remove any copy implying it works.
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
- [ ] No `/web` at repo root; no broken references to it.
- [ ] Mobile scaffold labelled; nobody can mistake it for a working app.
- [ ] CI runs lint + tests on PRs and passes on `main`.
- [ ] No secrets or real phone numbers anywhere in the repo.

## Risks

Deleting the wrong web copy (diff both first, keep the newer PR #11
version); tooling churn eating product time — timebox this phase.
