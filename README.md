# Part-Timers (part-timers)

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

Status at 27 Dec 2026 (PRs #16-#19 merged):

| Part | Built | Stubbed / planned |
|---|---|---|
| Legacy API (`services/api/server.js`) | Express + SQLite, WhatsApp OTP, guest jobs, apply/post flows; serves production on Vercel | Ephemeral DB; hosted Postgres pending |
| Web (`apps/web`) | React + Vite landing, `account.html` signed-in app | Full pre/post-login dashboards; testimonials placeholder |
| Mobile (`apps/mobile`) | Flutter screens wired to legacy API, OTP login, signed APK workflow | Earnings/offers/messages placeholders; nearby not location-filtered |
| v2 API (`services/api/src/`) | TypeScript Express, PostgreSQL/PostGIS, health + guest jobs, Jest tests | Not production-wired; auth and core domain are Phases 2-3 |

Live: https://part-timers.vercel.app/ ·
APK: https://github.com/SUJITHCHALLA12/part-timers/releases/download/v0.1.0/part-timers-v0.1.0.apk
Phase plan: [`docs/implementation/`](docs/implementation/README.md)

## v2 plan

v2 rebuilds the backend as a proper mobile-first product (Phase 1 merged, not yet production-wired):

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

OTP sign-in is sent with the official Meta WhatsApp Cloud API (`services/api/whatsapp.js`). Without WhatsApp configuration, OTPs are printed to the server console in development only; in production (`NODE_ENV=production`) OTP requests fail instead of falling back to the console.

1. In Meta for Developers, create an app and add the WhatsApp product.
2. Use the test number first, or add your own sending number (it must not be registered in the WhatsApp app).
3. Create an Authentication message template with a copy-code button named `part_timers_otp` (or set `WHATSAPP_OTP_TEMPLATE` to your template name) and wait for approval.
4. Create a permanent system-user access token with WhatsApp messaging permissions.
5. Copy `services/api/.env.example` to `services/api/.env` and set `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and optionally `WHATSAPP_API_VERSION` (default `v23.0`), `WHATSAPP_OTP_TEMPLATE` (default `part_timers_otp`), and `WHATSAPP_OTP_TEMPLATE_LANG` (default `en`). Never commit real tokens or IDs.

Note: WhatsApp authentication messages are charged per message in India, and a payment method is required to message recipients beyond the test recipient list.

## Development workflow

- **One branch per pull request.** Every change — feature, fix, or docs — goes on its own branch and is opened as a PR against `main`.
- **Test before you push.** Run and verify your change locally before pushing the branch.
- **Test before you merge.** A PR is merged only after the change has been checked and reviewed; do not merge untested work.
- Keep PRs small and focused so they are easy to review.

## Contributing and project context

- Read [`AGENTS.md`](AGENTS.md) before contributing — it holds the working rules and project context for contributors and AI agents.
- Browse the [open issues](https://github.com/SUJITHCHALLA12/part-timers/issues) to see planned work, bugs, and discussion. Pick an issue, branch for it, and open a PR.
