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
optional `lat`, `lng`, `radius_m`, `category`, `q`, `limit`, `cursor`).
Guest responses never include phone numbers or exact locations; distance is
approximate. Auth/OTP is Phase 2, applications/hiring is Phase 3.

Checks: `npm run lint`, `npm run typecheck`, `npm test` (integration tests
run only when `TEST_DATABASE_URL` points at a real PostgreSQL/PostGIS).
