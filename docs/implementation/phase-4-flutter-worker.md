# Phase 4 — Flutter worker app

Status: partial (27 Dec 2026). PR #33 wires worker applications; profile name and area use the v2 API in the current profile slice. Saved jobs and location-based discovery remain incomplete. PR #16 merged real screens
(login/OTP, jobs, detail, post-a-job, account) on the legacy API
with labelled placeholders; this phase rewires to v2 and completes
the worker loop. Related issues: #9 (location privacy), #10
(offline/a11y/i18n). Depends on: Phases 2-3.

## Goal

The stub becomes a real Android-first worker app wired to the v2 API:
sign in, maintain a profile, discover jobs, apply, and track application status.

## Scope in

- Feature-first structure under `apps/mobile/lib/features` (today:
  `lib/screens` + `lib/data` + `lib/services`); one API
  client with token storage in secure storage, refresh handling, and
  standard error mapping to user-friendly localised messages.
- WhatsApp OTP sign-in screens (phone, code, resend cooldown), profile
  completion (name, area, categories, availability).
- Location permission with a clear why; manual area selection fallback
  when permission is denied — the app must still work.
- Nearby jobs feed as home: cards show distance, pay, timing, category,
  employer rating; filter chips (distance, category, today/this week);
  pull-to-refresh, pagination, loading/empty/error states; empty feed
  offers widening radius, never a dead end.
- Job detail and apply in two taps; my-applications list with statuses;
  withdraw; hired view reveals contact/address from the API only.
- Design system: shared theme/components, large tap targets, works on
  low-end Android and slow networks, no hard-coded strings (Hindi and
  regional-language readiness), accessibility labels and text scaling.
- Widget/unit tests for feed, auth and apply flows with a fake API;
  analyse clean in CI.

## Scope out

Employer flows (Phase 5), push notifications (Phase 6), payments,
iOS release, maps SDK unless a later decision adds it.

## Acceptance criteria

- [ ] On a real low-end Android device: sign in, feed loads nearby jobs,
      apply, status updates — against staging.
- [ ] Denied location permission still yields a usable feed by area.
- [ ] No phone/exact address shown before hire, anywhere in the UI.
- [ ] `flutter analyze` and tests pass in CI.

## Risks

Location permission drop-off (explain value before asking); OTP autofill
limits on WhatsApp codes (make manual entry effortless); building
employer UI early and diluting the worker experience.
