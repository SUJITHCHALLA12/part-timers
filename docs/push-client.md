# Push client (issue #99, client slice)

Registration is live on web and mobile, consent-first. The sender is
a separate slice; this note is the contract it must deliver against.

## What the clients do

- **Consent first.** No permission prompt on load, sign-in or app
  start. The prompt appears only when a signed-in user taps
  "Turn on push notifications" in Notifications (web dashboard tab /
  mobile Notifications screen).
- **Register / unregister.** On opt-in the client registers its token
  with `POST /api/v1/me/device-tokens` `{ token, platform }`. After
  later sign-ins it silently re-registers if already opted in and
  permission is still granted. Sign-out unregisters
  (`POST /api/v1/me/device-tokens/unregister`) before the session is
  cleared; "Turn off" unregisters and unsubscribes/deletes the token.
  Token rotation (web `pushsubscriptionchange`, FCM `onTokenRefresh`)
  re-registers and unregisters the previous web token.
- **Graceful states.** Unsupported browser/device, denied permission,
  offline and not-yet-configured all show plain copy and keep in-app
  notifications working. No fake tokens are ever registered.

## Token formats by platform

| platform | token value |
| --- | --- |
| `web` | Web Push subscription JSON: `{"endpoint": "...", "keys": {"p256dh": "...", "auth": "..."}}` |
| `android` / `ios` | FCM registration token string |

**Sender gap:** `tokensForUser` currently returns token strings
without their platform, so the sender cannot tell a web subscription
from an FCM token. The sender slice must extend the repository to
return `{ token, platform }` pairs (and prune rows the provider
reports invalid/gone).

## Configuration still needed (owner/provider setup)

- **Web:** generate a VAPID key pair. Set the public key as
  `VITE_VAPID_PUBLIC_KEY` where the web app is built (it is public by
  design) and keep the private key only in the sender's server
  secrets. Until the public key exists the web opt-in card says push
  is not set up yet. Service worker: `apps/web/public/sw.js`.
- **Mobile:** create the Firebase project, add
  `google-services.json` (Android, package `com.parttimers.*` as
  generated in CI) and `GoogleService-Info.plist` + APNs key (iOS).
  Until then Firebase init fails closed and the mobile opt-in card
  says push is not set up yet. Android 13+ also needs
  `POST_NOTIFICATIONS` in the generated manifest: add it to the
  permission injection in `.github/workflows/android.yml`
  (same pattern as the location permissions) if the merged
  manifest from the FCM library does not already declare it.

## Payload / deep-link contract

Sender payload stays privacy-safe (existing `buildPushPayload`):
generic title/body plus `data: { type, job_id?, application_id? }`.
No phone numbers, names, exact locations or message text.

- Web: service worker maps `data.type` to `/?tab=notifications`
  (`message_received` -> `/?tab=messages`); an explicit same-origin
  `data.url` of `/?tab=<known tab>` or `/job/<id>` is honoured,
  anything else falls back to the notifications tab.
- Mobile: employer-side types open `/applicants`, worker-side types
  open `/applications`, everything else `/notifications`, for both
  background taps and terminated-app starts.
