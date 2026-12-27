# Fixes and backlog

Status as of 27 Dec 2026. Phase status lives in
[README.md](README.md). Items are ordered by unblocking value.
"Owner" = Sujith's step; everything else is agent-ready.

## Blockers

1. **API CI workflow not on `main`** (issue #6). The ready workflow
   `.github/workflows/api-ci.yml` (PostGIS service, lint, typecheck,
   migrate, seed, test) could not be pushed through the GitHub
   integration: `403 Resource not accessible by integration` — the
   integration lacks workflows permission. Owner options: grant the
   GitHub app workflows permission, or add the file manually from this
   branch. Until then CI does not run on API PRs.
2. **PostGIS integration proof** (issue #6). Integration tests
   (migrations apply, GiST index exists, nearby inside/outside radius
   + ordering) skip without `TEST_DATABASE_URL`. They pass or fail
   for real only once item 1 lands (CI service) or someone runs them
   against local compose Postgres.
3. **`npm audit` not run.** The build machine's registry policy
   returns 403 for the audit endpoint (tried 27 Dec 2026). Run
   `cd services/api && npm audit` on a normal network, or add audit
   to CI once item 1 lands. Do not claim a clean audit until then.

## In progress elsewhere

4. **Phase 1 finish + Phase 3 core domain.** Phase 2 OTP/JWT code is
   merged (PR #22), and the first Phase 3 profile read/update slice is
   merged (PR #26). Next API work is jobs and applications, with additive
   migrations and real PostGIS integration proof. The legacy API keeps
   serving production until v2 cutover parity is proven.
5. **WhatsApp OTP real-send setup** (owner step, issue #2). Template
   `part_timers_otp` is approved/active; a real send still needs the
   test recipient / permanent token setup in Meta and env vars set
   where the API runs. Secrets are the owner's to create — never
   commit them.

## Known defects and leftovers

6. **Android signing suspect.** `.github/workflows/android.yml`
   checks `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS` but not
   `KEY_PASSWORD`, then writes `keyPassword=$KEY_PASSWORD`. If that
   secret is unset, signing fails without naming the cause. Fix:
   fall back to `KEYSTORE_PASSWORD` when `KEY_PASSWORD` is empty
   (workflow edit — needs item 1's permission or a manual edit;
   secrets themselves are the owner's).
7. **PR #11 review leftovers.** (a) An expired/revoked legacy token
   can skip the public landing for the old login screen — verify on
   the React site and fix the token check. (b) Public
   `GET /api/jobs/public` still lacks tests proving it is
   unauthenticated and exposes only safe fields. (OTP intent loss,
   the third finding, was addressed in the React build.)
8. **Labelled stubs with no backend yet:** messaging, notifications,
   earnings (web + mobile placeholders), testimonials placeholder.
   Sample/mock data must stay clearly labelled; no phone numbers for
   guests, ever. Real versions land in Phases 3/6, not as fake UI.

## V2 production wiring / cutover checklist

- [ ] API CI green on `main`, including PostGIS integration tests
- [ ] Managed PostgreSQL/PostGIS provisioned; `DATABASE_URL` set as a
      secret where the v2 API runs; migrations applied there
- [ ] Parity check: guest jobs, OTP, worker apply/history, and employer post/review flows against v2
- [ ] Web/mobile pointed at `/api/v1` behind a flag, legacy fallback
- [ ] Health/uptime check on `/api/v1/health`; logs PII-free verified
- [ ] Cutover PR separate from feature PRs; rollback = flag off
- [ ] Legacy SQLite data migration plan (users/jobs) or explicit
      fresh-start decision recorded in `docs/decisions.md`

## Owner decisions needed

- Grant GitHub app workflows permission, or add `api-ci.yml` manually
- Launch city/area (one area first — liquidity over coverage)
- Employer verification level at launch (issue #8)
- Who pays later: commission vs subscription (payments stay deferred)
- Support/ops owner for disputes and no-shows
- Play Store developer account readiness (issue #7)

## Ready-to-paste prompts

Phase 3 next slice (with a working PostGIS test database):

```text
Read AGENTS.md and docs/implementation/phase-3-core-domain.md.
Continue v2 Phase 3 in small slices: authenticated worker apply and
withdraw with an additive applications migration, then employer job
posting and review transitions. Use real PostGIS integration tests for
database work. Keep the legacy API untouched. Report what is built,
stubbed, and verified.
```

CI/audit hardening (after workflows permission):

```text
Add .github/workflows/api-ci.yml from the docs-fixes-pass branch,
confirm CI runs lint/typecheck/migrate/seed/test with the PostGIS
service on a PR, fix what it finds, and add an npm audit step.
Report the CI run link and audit result honestly.
```
