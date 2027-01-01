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

- **Live site:** https://part-timers.vercel.app
- **Android APK (0.2.1+3):** https://github.com/SUJITHCHALLA12/part-timers/releases/download/v0.1.0/part-timers-v0.1.0.apk
- **Repository:** https://github.com/SUJITHCHALLA12/part-timers

> Current stage (1 Jan 2027): the product is built and live end to end —
> web, Android app and API — with migrations 0001–0021 applied. The next
> milestone is launch: first real job listings and employers.

## How it works

### Workers

1. Sign up with a mobile number and verify with a WhatsApp OTP.
2. Complete your profile (name, date of birth, qualification / current
   role), add and verify a Gmail address, and take a quick tour.
3. Your dashboard shows jobs **nearby** or **all jobs**, with clear pay,
   area and timings, a category slider and search with auto-suggestions.
4. Apply to jobs, message the client once hired, complete the work and
   build a track record with ratings and certificates.
5. Earn **referral coins** for inviting others — 10 coins convert to
   1 **Connect**, used to connect with clients.

### Clients

1. Sign up and verify the same way, then log in as a client.
2. Post a part-time job with pay, area, shift and pay timings.
3. Review applicants, shortlist, make an offer, and select who to hire.
4. Message hired workers, mark work complete and rate them.

Worker and client dashboards are completely separate: workers see job
feeds, applications, saved jobs, earnings and Connects; clients see
posting, applicants and incoming Connects. The login page offers
"Log in as a worker" / "Log in as a client" links below the login form.

## Safety

- Phone numbers are shared only after a worker accepts a client's offer,
  and every reveal is logged.
- Job locations are snapped to roughly 300 m until hiring.
- Consent versioning, in-app reporting and account deletion are built in.
- Fees are being finalised; no live payouts yet — earnings shown in the
  app are expected amounts.

## What's built

| Part | Status |
|---|---|
| Web (`apps/web`) | Vite + React. Signed-out marketing landing, separate signed-in worker/client dashboards, signup onboarding with Gmail OTP and quick tour, category slider, location toggle, search auto-suggestions, messages and earnings screens, saved jobs, notifications, profiles with photo, SEO canonicals and sitemap. |
| Mobile (`apps/mobile`) | Flutter, Android first, version 0.2.1+3. Same flows as web: OTP sign-in, onboarding, role dashboards, nearby/all jobs, post-a-job, applicants, messages, earnings, Connects, referral coins and coin plans, push registration, passkey/TOTP sign-in UI. |
| API (`services/api/src/`) | TypeScript Express on PostgreSQL/PostGIS (primary/fallback). OTP auth, passkey/TOTP, onboarding, jobs with filters and cursor paging, applications, offer/accept hiring, completion and ratings, saved jobs, notifications and push, messaging, earnings, payment details (masked only), consent, reports, certificates, Connects, referral coins and coin purchasing plans (config-gated: buying stays disabled until a payment provider is configured; coins credit only on signed payment confirmation). Migrations 0001–0021 applied on both databases; 0022 (coin purchases) must be applied on both before merging/enabling. CI runs typecheck, lint and tests. |

Sign-in options: WhatsApp OTP (primary), passkeys and TOTP authenticator
apps where configured. Push notifications are consent-first and stay
honestly "not set up yet" until transport keys are configured.

## Roadmap

- First real listings and employers (launch)
- Production WhatsApp OTP sending (business number and payment setup)
- Live payouts once the fee model is decided
- Google Play Store release
- Telugu/Hindi language support and offline improvements

## Quickstart

```sh
npm run install:api    # API dependencies
npm run install:web    # web dependencies
npm run dev:api        # API on http://localhost:3000
npm run dev:web        # Vite dev server for apps/web
npm run test:api       # API tests (PostGIS integration needs TEST_DATABASE_URL)
npm run lint:api       # API lint
npm run typecheck:api  # API TypeScript check
```

API local setup (PostGIS, migrate, seed) is in
[`services/api/README.md`](services/api/README.md). Phase status and the
backlog live in [`docs/implementation/`](docs/implementation/README.md).

## WhatsApp OTP setup (Meta Cloud API)

OTP sign-in uses the official Meta WhatsApp Cloud API. Without WhatsApp
configuration, OTPs print to the server console in development only; in
production OTP requests fail instead of falling back to the console.

1. In Meta for Developers, create an app and add the WhatsApp product.
2. Use the test number first, or add your own sending number (it must not
   be registered in the WhatsApp app).
3. Create an Authentication template with a copy-code button named
   `part_timers_otp` (or set `WHATSAPP_OTP_TEMPLATE`) and wait for approval.
4. Create a permanent system-user access token with WhatsApp messaging
   permissions.
5. Copy `services/api/.env.example` to `services/api/.env` and set
   `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` (optionally
   `WHATSAPP_API_VERSION`, `WHATSAPP_OTP_TEMPLATE`,
   `WHATSAPP_OTP_TEMPLATE_LANG`). Never commit real tokens or IDs.

WhatsApp authentication messages are charged per message in India, and a
payment method is required beyond the test recipient list. SMS OTP is
deliberately not used: per-message SMS pricing adds up quickly for a
free-to-join platform, and WhatsApp fits how people in India already
communicate.

## Development workflow

- **One branch per pull request.** Every change goes on its own branch
  and is opened as a PR against `main`; branches are kept after merge.
- **Test before you push and before you merge.** A PR merges only after
  checks pass and the change has been verified.
- Keep PRs small, focused and short in their commit messages.
- Read [`AGENTS.md`](AGENTS.md) before contributing — it holds the
  working rules and project context.
- Browse the [open issues](https://github.com/SUJITHCHALLA12/part-timers/issues)
  for planned work and discussion.
