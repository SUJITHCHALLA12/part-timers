# Phase 2 — Auth: WhatsApp OTP and JWT sessions

Status: ~20%, in progress (27 Dec 2026). Legacy WhatsApp OTP
(`services/api/otp.js`, `whatsapp.js`) already serves web/mobile;
this phase is the v2 equivalent. Related issue: #2 (finish OTP
login via WhatsApp). Depends on: Phase 1. Blocks: Phases 3-6.

## Goal

Phone-number sign-in via WhatsApp OTP only — no Twilio, no Firebase
Auth, no SMS OTP — with sessions web and mobile can share.

## Scope in

- `POST /api/v1/auth/otp/request` and `/auth/otp/verify`; Indian mobile
  validation and E.164 normalisation; generic responses that do not
  reveal whether a number is registered.
- OTP sent via Meta WhatsApp Cloud API authentication template
  `part_timers_otp` (copy-code button). Env: `WHATSAPP_ACCESS_TOKEN`,
  `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION`,
  `WHATSAPP_OTP_TEMPLATE`, `WHATSAPP_OTP_TEMPLATE_LANG`. Setup steps stay
  in the README. Never commit real tokens or IDs.
- Codes: 6 digits, hashed at rest, short expiry (minutes), max attempts,
  single use, resend cooldown. Rate-limit per phone and per IP;
  authentication messages cost money per message in India, so caps are a
  cost control as well as an abuse control.
- Dev without WhatsApp config prints the code to the server console only;
  production (`NODE_ENV=production`) fails closed — never console fallback,
  never log phone numbers or codes.
- Sessions: short-lived JWT access token + rotating refresh token
  (hashed at rest, revocable, reuse detection), logout, `GET /auth/me`,
  role claim (worker/employer/both) enforced in middleware.
- First sign-in creates the user; profile completion is Phase 3.
- Web OTP modal (React site, PR #17) repointed at the v2 endpoints; same UX contract:
  phone -> code -> signed-in state, sign out.
- Tests: request/verify happy path with a fake WhatsApp sender, wrong/
  expired/reused code, attempt and rate limits, refresh rotation/reuse,
  production fail-closed.

## Scope out

Social login, passwords, email auth, employer verification/KYC,
account deletion flows beyond a documented later requirement.

## Acceptance criteria

- [ ] Real WhatsApp OTP sign-in works end to end on staging.
- [ ] No phone or OTP appears in logs or API responses to other users.
- [ ] Abuse limits proven by tests; OTP send volume is capped.
- [ ] Missing WhatsApp config in production fails OTP requests safely.

## Risks

Meta template approval and payment-method setup lead time (start early);
WhatsApp number eligibility (sending number must not be registered in
the consumer app); OTP cost abuse without caps.

## Update (27 Dec 2026): passkeys and TOTP two-step verification

- WebAuthn passkeys added to the v2 API: creation and login use the
  device screen lock or biometric (`userVerification: "required"`), no
  OTP in the passkey flow. OTP remains for first sign-in and account
  recovery before a passkey exists. Production needs `WEBAUTHN_RP_ID` +
  `WEBAUTHN_ORIGINS`; Android needs Digital Asset Links on the RP
  domain (pending, owner step).
- TOTP authenticator two-step verification added: setup/confirm with
  one-time recovery codes, login gating via a 5-minute `mfa_token` for
  both OTP and passkey login, replay protection, attempt caps. OTP
  fallback does not bypass TOTP when enabled; recovery codes are the
  recovery story. Production needs `TOTP_ENCRYPTION_KEY`.
