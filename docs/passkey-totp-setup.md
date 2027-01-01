# Passkey + Authenticator Two-Step Setup

Passkey domain (chosen 27 Dec 2026): **`part-timers.vercel.app`**.
Passkey creation/login uses the device screen lock or biometric — no OTP in
that flow. WhatsApp OTP remains for first sign-in and account recovery.
Authenticator (TOTP) two-step, when enabled, gates both OTP and passkey
login: login returns a 5-minute `mfa_token`, exchanged for a full session
at `POST /api/v1/auth/totp/verify`. OTP does not bypass TOTP.

## 1. API environment (non-secret values)

Set these where the v2 API runs (Cloud Run env vars, or local
`services/api/.env` for development — never commit `.env`):

```text
WEBAUTHN_RP_ID=part-timers.vercel.app
WEBAUTHN_RP_NAME=Part-Timers
WEBAUTHN_ORIGINS=https://part-timers.vercel.app
```

Local development only: `WEBAUTHN_RP_ID=localhost` and
`WEBAUTHN_ORIGINS=http://localhost:5173` (match your dev web origin).
Production fails closed for passkey endpoints if RP ID/origins are missing.

## 2. TOTP encryption key (secret — owner generates and sets it)

Generate it yourself and store it only in a secret manager (Cloud Run:
Secret Manager, mounted as env var `TOTP_ENCRYPTION_KEY`) or your local
`.env`. Never commit it, never paste it in chat or a PR:

```bash
openssl rand -base64 32
```

Losing/rotating this key makes existing authenticator secrets undecryptable
(users would re-enrol), so back it up in the secret manager like
`JWT_SECRET`. Production fails closed for TOTP setup/verify without it.

## 3. Android Digital Asset Links

`apps/web/public/.well-known/assetlinks.json` links the domain to the
Android app so Credential Manager passkeys work in the app. It ships with
the website build and must be reachable, with no redirect, at:

```text
https://part-timers.vercel.app/.well-known/assetlinks.json
```

Current contents use package `com.parttimers.part_timers_mobile`
(CI generates the Android project with
`flutter create --org com.parttimers --project-name part_timers_mobile`)
and the pinned release certificate SHA-256 fingerprint. If the release
key ever changes, replace it with the new keystore fingerprint — get it
from your own keystore:

```bash
keytool -list -v -keystore <your-release-keystore.jks> -alias <your-key-alias>
# copy the "SHA256:" fingerprint line, colons included
```

If the app later ships through Google Play with Play App Signing, add the
Play signing certificate fingerprint as a second entry. After deploying,
verify the URL returns the JSON (HTTP 200, `application/json`), e.g. with
Google's Digital Asset Links tester / `curl -i`.

Android ceremonies also need the app origin in `WEBAUTHN_ORIGINS`,
alongside the web origin: `android:apk-key-hash:<base64url SHA-256 of
the release certificate>` (the same fingerprint as in
`assetlinks.json`, base64url-encoded without padding). Without it the
API rejects Android passkey responses even when asset links verify.

## 4. Test the passkey ceremony

Client UI ships on web (sign-in modal + dashboard "Sign-in security")
and mobile (sign-in screen + Profile → Sign-in security): passkey
enrol/list/remove, passkey sign-in, authenticator setup/confirm/
disable, recovery codes, and the `mfa_token` step after OTP or
passkey sign-in. Until the env above is set where the API runs, the
endpoints fail closed (503) and the UI says passkeys/two-step are not
switched on yet; WhatsApp OTP keeps working.

Web (once the API runs with the env above):

1. Sign in with WhatsApp OTP.
2. Create a passkey — the browser asks for screen lock/biometric.
3. Sign out, sign in with the passkey — screen lock/biometric only, no OTP.
4. Revoke the passkey in settings and confirm passkey login then fails.

Android: same flow in the app once the asset links file is live with the
real fingerprint and the app build is signed with that keystore. A debug
build needs its debug keystore fingerprint added too, or passkeys will not
be offered.

## 5. Authenticator two-step

1. Signed in, start TOTP setup — scan the `otpauth://` QR (or type the
   secret once) into an authenticator app.
2. Confirm with a 6-digit code; save the 10 recovery codes somewhere safe
   (shown once, stored hashed server-side).
3. Sign out and in again: OTP or passkey first, then the authenticator
   code (or one recovery code, each usable once).
4. Disabling two-step requires a current code or a recovery code.

## Domain migration: vercel.app is temporary

`part-timers.vercel.app` is the current, temporary passkey domain. A custom
domain will replace it after purchase. All domain values live in env/config
only (`WEBAUTHN_RP_ID`, `WEBAUTHN_ORIGINS`, asset links location) — nothing
is hard-coded in API code. (The mobile app's default `API_BASE_URL` points
at the Vercel URL but is overridable via `--dart-define=API_BASE_URL=...`.)

When the custom domain is purchased:

1. Point the website at the new domain; confirm
   `https://<new-domain>/.well-known/assetlinks.json` serves the same file
   (it ships from `apps/web/public/.well-known/`, so it moves with the
   site; update the Android app's associated domain/RP configuration to
   match).
2. Update API env: `WEBAUTHN_RP_ID=<new-domain>`,
   `WEBAUTHN_ORIGINS=https://<new-domain>`. `WEBAUTHN_ORIGINS` is a
   comma-separated list, so during transition both origins can be listed
   (`https://<new-domain>,https://part-timers.vercel.app`) — note the RP ID
   itself is single-valued, so passkey ceremonies still bind to whichever
   RP ID is configured.
3. **Existing passkeys will NOT work on the new RP ID.** Passkeys are
   cryptographically bound to the RP ID they were created under; there is
   no migration. Users sign in once with WhatsApp OTP on the new domain
   and re-register a passkey. Old passkey records can be cleaned up after
   the transition.
4. Keep WhatsApp OTP and TOTP as the bridge during migration: OTP login
   works throughout, and **TOTP authenticator enrolment and recovery codes
   are completely unaffected** by the domain move.
5. Announce the change before switching RP ID so users are not surprised
   that passkey sign-in stops working until they re-register.
