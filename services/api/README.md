# Part-Timers – part-time work board (phone-OTP login)

Node.js + SQLite + WhatsApp Cloud API OTP. Workers and recruiters log in with a phone number; anyone can post work or apply.
Poster phone numbers are shown only to workers who applied; applicant phones only to the poster (enforced on the server).

## Run locally (DEV mode, no WhatsApp cost)
    npm install
    cp .env.example .env     # leave WhatsApp fields empty
    npm start                # open http://localhost:3000
The OTP is printed in the terminal and shown on screen in development only.

## Turn on real WhatsApp OTP
See "WhatsApp OTP setup" in the root README. In short: create a Meta app with the WhatsApp product, approve an Authentication template named `part_timers_otp` with a copy-code button, create a permanent system-user token, then set `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` (and optionally `WHATSAPP_API_VERSION`, `WHATSAPP_OTP_TEMPLATE`, `WHATSAPP_OTP_TEMPLATE_LANG`) plus a long random `JWT_SECRET` in `.env`. Set `NODE_ENV=production` and restart; OTPs then arrive on WhatsApp and are no longer shown on screen. If WhatsApp is not configured, production OTP requests fail instead of falling back to the console.

India note: WhatsApp authentication messages are charged per message in India, and a payment method is required beyond test recipients.

## Deploy
Any Node host works (Render, Railway, Fly.io, a VPS). Use a persistent disk for `part-timers.db`
(or set DB_FILE), set the env vars, run `npm start`, and serve over HTTPS.

## Phase 1 v2 API (TypeScript + PostgreSQL/PostGIS)

The legacy MVP above (`server.js`, SQLite) keeps running unchanged. The v2
API lives in `src/` and is not wired to production traffic yet; cutover is a
separate PR after parity checks (see `docs/implementation/phase-1-backend.md`).

Local setup:

    docker compose -f infra/docker-compose.yml up -d   # from repo root
    cd services/api
    npm install
    export DATABASE_URL=postgres://part_timers:part_timers_dev@localhost:5432/part_timers
    npm run migrate
    npm run seed        # local development only, fake demo data
    npm run start:v2    # or: npm run dev:v2

Endpoints so far: `GET /api/v1/health`, `GET /api/v1/jobs` (guest open jobs;
optional `lat`, `lng`, `radius_m`, `category`, `q`, `limit`, `cursor`), and
Phase 2 auth: `POST /api/v1/auth/otp/request`, `POST /api/v1/auth/otp/verify`,
`POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`.
Guest responses never include phone numbers or exact locations; distance is
approximate. Worker applications are available at `POST /api/v1/jobs/:jobId/applications`, `GET /api/v1/applications/me`, and `POST /api/v1/applications/:applicationId/withdraw`. Employers can create a job with `POST /api/v1/jobs`; shortlist/reject/hire and job editing remain Phase 3 work.

Phase 2 auth notes: WhatsApp OTP only (template `part_timers_otp`, env
`WHATSAPP_*` above). Codes are 6 digits, HMAC-hashed at rest, 5-minute expiry,
5 attempts, 30-second resend cooldown, capped per phone (5/hour, 10/day) and
per IP (20/hour). Sessions are a 15-minute JWT access token plus a rotating
30-day refresh token (hashed at rest, reuse revokes the token family).
Production requires `DATABASE_URL` and `JWT_SECRET` (min 32 chars) and fails
closed without WhatsApp config — no console fallback. In development without
WhatsApp config the code is printed to the server console (masked phone).
The legacy web client still uses the old `/api/otp/*` endpoints until the v2
cutover PR; repointing it is a documented follow-up, not done here.

Checks: `npm run lint`, `npm run typecheck`, `npm test` (integration tests
run only when `TEST_DATABASE_URL` points at a real PostgreSQL/PostGIS).

Phase 3 profile slice: authenticated `GET /api/v1/profile/me` and
`PATCH /api/v1/profile/me` read or update the signed-in user's display name
and area. The profile API does not accept role or phone changes.

Passkeys (WebAuthn) and authenticator two-step verification:

- Passkey creation and login use the device screen lock or biometric
  (`userVerification: "required"`); no OTP is involved in the passkey
  flow. OTP remains for first sign-in and account recovery before a
  passkey exists. Endpoints: `POST /api/v1/auth/passkeys/register/options`
  and `/register/verify` (signed in), `POST /api/v1/auth/passkeys/login/options`
  and `/login/verify` (discoverable credentials), `GET /api/v1/auth/passkeys`,
  `DELETE /api/v1/auth/passkeys/:id`. Challenges are server-side,
  single-use, 5-minute expiry; counter regression is rejected (clone
  detection). Production requires `WEBAUTHN_RP_ID` (the domain) and
  `WEBAUTHN_ORIGINS`; without them passkey endpoints fail closed.
  Android passkeys additionally need Digital Asset Links
  (`/.well-known/assetlinks.json`) on the RP domain — a later setup step.
- TOTP two-step verification (authenticator apps): `POST /api/v1/auth/totp/setup`
  returns the `otpauth://` URI and secret once, `POST /api/v1/auth/totp/confirm`
  enables it and returns 10 single-use recovery codes once (hashed at
  rest), `GET /api/v1/auth/totp/status`, `DELETE /api/v1/auth/totp`
  (requires a valid code or recovery code). Secrets are AES-256-GCM
  encrypted with `TOTP_ENCRYPTION_KEY` (32-byte base64; production fails
  closed without it). When TOTP is enabled, OTP and passkey login return
  a 5-minute `mfa_token` instead of a session; `POST /api/v1/auth/totp/verify`
  with a code or recovery code exchanges it for the full session.
  OTP fallback does NOT bypass TOTP when it is enabled — recovery codes
  are the way back in if the authenticator is lost. Codes are
  replay-protected per time-step and verify attempts are capped.
