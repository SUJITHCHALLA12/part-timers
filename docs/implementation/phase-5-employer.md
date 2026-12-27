# Phase 5 — Employer flows

Status: partial (27 Dec 2026). The v2 API can create jobs; web/mobile posting and applicant review still use legacy/local flows. Hire/rate and the remaining v2 wiring are this phase. Related issues: #3, #8.
Depends on: Phases 3-4. Blocks: Phase 6 launch.

## Goal

Employers post a job in under two minutes, review nearby applicants at
a glance, hire, and rate — in the same app with a role switch, and on
the web where it already exists.

## Scope in

- Role switch (worker/employer) in one app; employer profile for
  individuals and local businesses.
- Post-job flow: category, title, pay + period, date/time, headcount,
  location pin/area, description; sensible defaults, draft autosave,
  preview exactly as workers will see it (approximate distance, no
  phone/exact address).
- My-jobs list with status; edit/close/repost a job.
- Applicant review sorted by distance, rating and availability;
  one-tap shortlist/reject/hire; headcount enforced; hired workers'
  contact details revealed only to the employer who hired them.
- Completion: mark completed/no-show, rate the worker; worker rating of
  the employer appears on the employer profile.
- Web parity for posting/reviewing on the React site (PR #17);
  keep web and app flows consistent, app-first where they differ.
- Tests for post/review/hire flows and privacy (applicant phone hidden
  until hire).

## Scope out

Payments/commission, employer KYC beyond basic profile, bulk hiring,
chat, analytics dashboards.

## Acceptance criteria

- [ ] New employer posts a first job unaided in under two minutes
      (observed with a real user, not assumed).
- [ ] Hire flow end to end on staging, both roles, real devices.
- [ ] No applicant contact details visible before hire.
- [ ] Ratings appear on both profiles after completion.

## Risks

Fake/spam job postings (rate limits, report button, manual review for
the launch area); employers ghosting applicants (status nudges in
Phase 6 notifications); over-long posting form killing supply.
