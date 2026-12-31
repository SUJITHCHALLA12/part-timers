# Part-Timers (part-timers)

<p align="center"><img src="assets/logo.svg" alt="Part-Timers logo" width="160" /></p>

**Part-Timers is a location-first platform for part-time jobs in India.** It connects people looking for flexible, nearby part-time work with individuals and businesses who need reliable help close to them.

The idea is simple: a job should be easy to reach. Workers see opportunities near their location, and employers find people who can actually turn up — without long commutes, middlemen, or endless searching.

## Who it is for

### Workers

- Students, homemakers, and anyone looking for flexible part-time income
- Find part-time jobs near your location and choose work that fits your schedule
- Build a track record with ratings and completed jobs

### Employers

- Individuals and local businesses (shops, cafés, offices, events, households, and more)
- Post a part-time job and reach workers nearby
- Hire skilled, reliable people quickly for short shifts and recurring help

## How Part-Timers is different from Upwork and Fiverr

Upwork and Fiverr are built for remote, online freelance work — global, screen-based gigs where location does not matter.

Part-Timers is built for the opposite:

| | Upwork / Fiverr | Part-Timers |
| --- | --- | --- |
| Work type | Remote, online freelance gigs | In-person, part-time jobs |
| Location | Global; location is irrelevant | Location-first; nearby jobs in India |
| Workers | Freelancers selling digital services | Local part-time workers |
| Employers | Clients hiring online | Individuals and local businesses |
| Matching | Search, bids, and portfolios | Proximity, availability, and reliability |

In short: if the job needs a person to physically be there, Part-Timers is the platform for it.

## Current code

Status at 31 Dec 2026 (merged through #89; open PRs listed below are
not merged):

| Part | Built | Stubbed / planned |
|---|---|---|
| Legacy API | Deleted (it exposed phone numbers); non-v1 `/api/*` returns 404 | — |
| Web (`apps/web`) | React + Vite landing, worker/employer dashboards (#48), SEO (#51-#53, #70, #71), category slider (#85) | Saved jobs/notifications/ratings/edit-repost/deletion wiring open in #73; location picker/toggle open in #72/#84/#90; testimonials placeholder |
| Mobile (`apps/mobile`) | Flutter screens on v2 API: OTP, apply/history, post-a-job (#46), employer dashboard/applicants (#49), offer/accept contact (#54), profile photo (#65), back navigation (#66) | Wiring for saved jobs/notifications/ratings/edit-repost/deletion open in #74; messages/earnings screens not yet wired to the merged backends |
| v2 API (`services/api/src/`) | TypeScript Express, PostgreSQL/PostGIS (primary/fallback), OTP auth (#47), applications, employer posting/review/edit/repost, offer/accept hiring (#54), completion + ratings (#57), saved jobs (#63), notifications (#64), account deletion (#62), payment details (#67-#69), messaging (#77), earnings (#78), job filters + cursor paging (#83), consent versioning (#86), report review (#87), certificate badges (#88), category normalisation (#89); migrations 0001-0012 and 0014-0017 on `main`, 0013-0017 applied on both databases | Job-post v2 held in #76 (migration 0013, needs client form fields); push device tokens (#93, migration 0018) and category backfill (#94, migration 0019) open pending both-database confirmation; real WhatsApp OTP send is an owner setup step; no live payouts yet |

Live: https://part-timers.vercel.app/ ·
APK: https://github.com/SUJITHCHALLA12/part-timers/releases/download/v0.1.0/part-timers-v0.1.0.apk
Phase plan: [`docs/implementation/`](docs/implementation/README.md)


- `services/api` contains the TypeScript v2 API in `services/api/src/` (PostgreSQL/PostGIS). The legacy Node.js/Express + SQLite MVP has been deleted.
- `apps/web` contains the Vite + React website (PR #17), live on Vercel, using the v2 API.
- `apps/mobile` contains the Flutter app (PR #16): real screens on the v2 API; earnings/messages backends are merged (#77, #78) but their screens are not wired yet, and further wiring is open in PR #74.

Phase status, evidence and the fixes backlog live in
[`docs/implementation/README.md`](docs/implementation/README.md) and
[`docs/implementation/backlog.md`](docs/implementation/backlog.md).

## v2 plan

Phases 1-2 merged (#19, #22); Phase 3-6 backend slices merged through #89 (messaging, earnings, filters, consent, report review, certificates, category normalisation). Frontend wiring PRs #72/#73/#74/#84/#90 and held #76/#93/#94 are open, not merged. The full v2 target:

- **App:** Flutter (single codebase, Android first)
- **Backend:** Node.js with Express
- **Database:** PostgreSQL with PostGIS for location-based search (nearby jobs, radius matching)
- **Notifications:** Firebase Cloud Messaging (FCM)
- **Sign-in:** WhatsApp OTP
- **Payments:** Razorpay, added later once the core hiring flow is proven

### OTP cost note

SMS OTP at scale is expensive, and per-message pricing adds up quickly for a free-to-join platform. **v2 will not use Twilio.** Instead, sign-in will use WhatsApp OTP, which fits how people in India already communicate and keeps verification costs under control.

### Play Store target

The v2 Flutter app targets a **Google Play Store** release, so workers and employers in India can install Part-Timers like any other everyday app.


## WhatsApp OTP setup (Meta Cloud API)

OTP sign-in is sent with the official Meta WhatsApp Cloud API (v2 API sender in `services/api/src/`). Without WhatsApp configuration, OTPs are printed to the server console in development only; in production (`NODE_ENV=production`) OTP requests fail instead of falling back to the console.

1. In Meta for Developers, create an app and add the WhatsApp product.
2. Use the test number first, or add your own sending number (it must not be registered in the WhatsApp app).
3. Create an Authentication message template with a copy-code button named `part_timers_otp` (or set `WHATSAPP_OTP_TEMPLATE` to your template name) and wait for approval.
4. Create a permanent system-user access token with WhatsApp messaging permissions.
5. Copy `services/api/.env.example` to `services/api/.env` and set `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and optionally `WHATSAPP_API_VERSION` (default `v23.0`), `WHATSAPP_OTP_TEMPLATE` (default `part_timers_otp`), and `WHATSAPP_OTP_TEMPLATE_LANG` (default `en`). Never commit real tokens or IDs.

Note: WhatsApp authentication messages are charged per message in India, and a payment method is required to message recipients beyond the test recipient list.

## Quickstart

```sh
npm run install:api    # API dependencies
npm run install:web    # web dependencies
npm run dev:api        # v2 API on http://localhost:3000
npm run dev:web        # Vite dev server for apps/web
npm run test:api       # API tests (PostGIS integration needs TEST_DATABASE_URL)
npm run lint:api       # API lint
npm run typecheck:api  # API TypeScript check
```

V2 API local setup (PostGIS compose, migrate, seed) is in
[`services/api/README.md`](services/api/README.md).

## Development workflow

- **One branch per pull request.** Every change — feature, fix, or docs — goes on its own branch and is opened as a PR against `main`.
- **Test before you push.** Run and verify your change locally before pushing the branch.
- **Test before you merge.** A PR is merged only after the change has been checked and reviewed; do not merge untested work.
- Keep PRs small and focused so they are easy to review.

## Contributing and project context

- Read [`AGENTS.md`](AGENTS.md) before contributing — it holds the working rules and project context for contributors and AI agents.
- Browse the [open issues](https://github.com/SUJITHCHALLA12/part-timers/issues) to see planned work, bugs, and discussion. Pick an issue, branch for it, and open a PR.
