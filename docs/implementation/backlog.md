# Fixes and backlog

Status as of 29 Dec 2026 (PRs through #55 merged). Phase status lives in [README.md](README.md). Items are ordered
by unblocking value. "Owner" = Sujith's step; everything else is
agent-ready.

## Done since the 27 Dec backlog

- API CI / workflow config and v2 production deploy landed (#42-#45);
  v2 runs on primary/fallback PostgreSQL (`DATABASE_URL` /
  `DATABASE_URL_FALLBACK` — generic wording only on public surfaces).
- Mobile post-a-job wiring (#46), atomic OTP/refresh race fixes with
  concurrency tests (#47), web worker/employer dashboards (#48),
  mobile employer dashboard/applicants (#49), landing/SEO (#51-#53).
- Safety patch (#54): offer/accept hiring, contact reveal only after
  an accepted offer, legacy API deleted, location privacy tightened.
  Migration 0006 is the offer flow, 0007 profiles/report/block (#55) —
  number new migrations after 0007.

## Next slices (dependency order)

1. **Completion + ratings** (Phase 3/5): completed/no-show outcomes for
   accepted offers, both-side ratings, rating summaries on profiles.
2. **Employer edit/repost** (Phase 5): edit a live post, repost a
   closed/filled one; mobile + web wiring (UI currently says
   "not available yet").
3. **Saved-jobs backend** (Phase 4): replace the local-only saved set
   with persisted saved jobs; mobile + web.
4. **In-app notifications** (Phase 6): notification rows + list/read
   endpoints and clients; FCM push later (owner secrets).
5. **Account deletion + hardening** (Phase 6): self-serve deletion,
   report review tooling (reports land via #55, still open rows), block enforcement in
   job feed/search.
6. **Messaging / earnings backends**: still labelled stubs; build only
   after the hiring loop above is proven.

## Owner steps

- Real WhatsApp OTP send: template `part_timers_otp` is approved/active;
  a real send needs the test recipient / permanent token setup and env
  vars where the API runs. Secrets are the owner's — never commit them.
- Passkey setup: release keystore fingerprint for `assetlinks.json`,
  `TOTP_ENCRYPTION_KEY` / WebAuthn env, domain purchase later
  (existing passkeys then need re-registering).
- Device checks: token-refresh (sign in, wait 16 min, apply), full
  passkey ceremony, low-end Android performance.
- Decisions: launch city/area, employer verification level, who pays
  later, support/ops owner, Play Store developer account readiness.
- Employer seeing applicant phone numbers needs a policy confirmation;
  contact currently flows only through the accepted-offer path (#54).

## Known gaps

- PostGIS integration tests skip without `TEST_DATABASE_URL`; run them
  against local compose Postgres or a CI service database for proof.
- Icon buttons missing screen-reader labels; orange-on-white contrast
  weak for small text; Hindi option does nothing yet; location/distance
  filters and paging are the biggest Phase 4 gap.
- `npm audit` result not recorded; run it on a normal network and note
  the result here instead of claiming a clean audit.
