# Phase 6 — Notifications, polish and Play Store launch

Status: ~5%, not started (27 Dec 2026). Android APK workflow
exists; signing suspect is in backlog.md. Related issues: #5
(security), #7 (Play policy), #8 (safety), #10 (offline/a11y/i18n).
Depends on: Phases 4-5.

## Goal

A launchable product in one area: users are notified at the moments
that matter, trust signals are visible, and the Android app is on the
Google Play Store.

## Scope in

- FCM push: device registration, token refresh/cleanup, notifications
  for application received, shortlisted, hired, job starting soon,
  rating received. Deep links to the right screen. Notification
  preferences and quiet handling; never put phone numbers in payloads.
- Ratings polish: summaries, completed-jobs count, report/block user,
  basic moderation queue for reported jobs/users in the launch area.
- Hardening: error tracking, uptime/health checks, backups and a tested
  restore, rate limits reviewed, dependency and secret audit, privacy
  policy and terms pages, account/data deletion path.
- Play Store: developer account, app signing, release build, store
  listing (screenshots, description, data-safety form matching actual
  data use), internal -> closed -> production rollout, staged release.
- Website: React site (PR #17) is the client; guest browsing,
  sign-in and app-download paths work and are honest about what the
  web can and cannot do.
- Launch operations for one city/area: seed employers first, support
  contact, dispute/no-show handling owner, measure filled shifts and
  repeat employers per area before expanding geography.
- Payments remain out until the hiring loop is proven; Razorpay is a
  separate later phase with its own decision record.

## Scope out

iOS, payments, chat, multi-city expansion, recommendation ranking.

## Acceptance criteria

- [ ] Push notifications arrive and deep-link correctly on real devices.
- [ ] Play Store production release approved and installable.
- [ ] Privacy/data-safety declarations match actual behaviour.
- [ ] Backup restore tested; on-call/support owner named.
- [ ] First real hires completed in the launch area.

## Risks

Play review rejection (data safety, location permission justification);
notification spam causing uninstalls; launching wide with no liquidity
instead of dense in one area; OTP cost scaling with sign-ups.
