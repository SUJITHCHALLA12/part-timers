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
