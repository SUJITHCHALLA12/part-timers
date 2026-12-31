# Fixes and backlog

Status as of 31 Dec 2026 (merged through #89). Phase status lives in [README.md](README.md). Items are ordered
by unblocking value. "Owner" = Sujith's step; everything else is
agent-ready.

## Done since the 29 Dec backlog

- Completion/no-show outcomes + ratings (#57), employer edit/repost
  (#58), one category taxonomy (#59) and category-label
  normalisation everywhere (#89), coarse public location bands
  (#60), profile/job data design (#61), account deletion (#62),
  saved-jobs backend (#63), in-app notifications (#64), profile
  photo (#65), mobile back navigation (#66), payment details with
  masked storage plus review fixes and GSTIN-clear forms
  (#67, #68, #69), SEO canonical fixes (#70, #71), API CI (#75),
  hired-pair messaging backend (#77), worker earnings backend (#78),
  starting-screen/empty-state fixes (#81), job filters + cursor
  paging (#83), category slider (#85), consent versioning (#86),
  admin report review (#87), certificate badges (#88).
- Migrations 0013-0017 are applied and recorded on both databases
  (primary + fallback; generic wording only on public surfaces).
  On `main` that is 0001-0012 and 0014-0017; 0013 ships with the
  held PR #76 below, so it is applied ahead of its code merging.

## Open / held — do not describe as shipped

1. **Frontend wiring PRs (open, not merged):** #72 map/GPS picker,
   #73 web wiring (saved jobs, notifications, ratings, edit/repost,
   deletion), #74 the same for mobile, #84 location toggle and #90
   location toggle v2 (#90 states it supersedes #84). Review/merge
   these before building duplicates; messages/earnings screens
   still need wiring to the merged #77/#78 backends.
2. **Job-post v2 (#76, held):** shift time, pay timing and contact
   free-text filter, migration 0013 (already applied on both
   databases). Held until web/mobile post-a-job forms send the new
   required fields, or posting from current clients will fail
   validation.
3. **Push device tokens (#93) and category backfill (#94):**
   migrations 0018/0019. Merge only after each is applied and
   recorded on both databases (primary + fallback) and confirmed;
   #93 also needs its owner-set encryption key where the API runs
   and a client registration slice before anything registers.
   0018/0019 are reserved — check open PRs before numbering a new
   migration.

## Next slices (dependency order)

1. Land or close the open frontend wiring PRs above, then wire
   messages/earnings screens to #77/#78.
2. Client form fields for #76, then merge it.
3. Both-database confirmation for 0018/0019, then merge #93/#94;
   real push sending still needs owner provider setup.
4. Launch readiness: real WhatsApp OTP send (owner), device
   checks, Play Store preparation. No live payouts yet — payment
   details are stored masked only.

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
  weak for small text; Hindi option does nothing yet. Job filters + cursor paging are
  merged in the API (#83); location/distance UI is in the open
  frontend PRs (#72/#84/#90), not merged.
- `npm audit` result not recorded; run it on a normal network and note
  the result here instead of claiming a clean audit.
