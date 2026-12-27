# Phase 3 — Core domain: users, jobs, applications, hiring

Status: in progress; legacy API already has
jobs/apply/withdraw/my-posts/applicants to reach parity with.
Related issues: #3 (applications flow), #4 (profiles/nearby search),
#8 (fake-job safety), #9 (location privacy). Depends on: Phases 1-2.
Blocks: Phases 4-6.

## Goal

The marketplace loop works through the API alone: profile, post a job,
find it nearby, apply, shortlist, hire, complete, rate.

The first v2 slice adds authenticated profile reads and updates for the
existing display name and area fields (PR #26). PR #31 adds worker apply and withdrawal endpoints with an additive schema migration. This slice adds authenticated worker application history and connects apply, history, and withdrawal in Flutter. Employer job creation is now implemented in the current API slice. Job editing, shortlist/reject/hire, contact reveal, completion and ratings remain subsequent slices.

## Scope in

- Profiles: name, role(s), area/location, categories/skills, availability;
  employer profile (individual or business name). Minimum data first.
- Jobs: create/edit/close, category, title, description, pay amount in
  paise + period (hour/day/shift), start/end, headcount, location
  (`geography(Point,4326)`), status draft/open/filled/closed/expired;
  expiry job for stale postings.
- Discovery: nearby feed (radius, category, date filters, distance
  ordering, cursor pagination), job detail, guest view with approximate
  distance/area and no phone or exact address.
- Applications: apply, withdraw, shortlist, reject, hire; one active
  application per worker per job; state machine enforced server-side;
  headcount cannot be over-filled.
- Contact reveal: phone and exact address only after hire, only to the
  two parties; every reveal is an explicit, tested code path.
- Completion and ratings: mark completed/no-show, both sides rate;
  rating summary on profiles; one rating per party per job.
- Authorisation tests for every transition (worker cannot hire, employer
  cannot apply to own job, third parties see nothing private).

## Scope out

Chat, payments, notifications (Phase 6), disputes workflow, employer
KYC, search ranking beyond distance/recency/rating basics.

## Acceptance criteria

- [ ] Full loop passes in integration tests with two seeded users.
- [ ] Privacy tests: guests/applicants never receive phone/exact address.
- [ ] Invalid state transitions return standard errors, change nothing.
- [ ] Nearby feed paginates correctly and stays distance-ordered.

## Risks

State-machine edge cases (double hire, withdrawn after shortlist);
location precision leaking through distance values (round distances);
building for scale before one area has liquidity.
