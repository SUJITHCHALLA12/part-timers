# Push notifications setup (owner steps)

State: device-token storage (#93) and the sender are built. Sending
stays **disabled** until the owner completes the Firebase setup
below; until then in-app notifications are the only delivery and the
API reports `not_configured` internally rather than pretending.

## How it works

- Clients register a device token via `POST /api/v1/me/device-tokens`
  (stored as hash + ciphertext only) and unregister on sign-out.
- When an in-app notification commits (application received,
  shortlisted, offer, accepted/declined, withdrawn, message), the API
  enqueues a best-effort push attempt after commit. The queue is
  in-process and bounded; a restart drops pending attempts and the
  in-app inbox remains the source of truth. A durable outbox is a
  later slice (needs its own migration + worker).
- Payloads carry generic copy plus routing ids only — never a phone
  number, name, exact location or message text.
- Transient provider failures retry up to 3 attempts with backoff.
  Tokens the provider reports dead (`UNREGISTERED`,
  `SENDER_ID_MISMATCH`, malformed-token `INVALID_ARGUMENT`) are
  deleted so they are not retried forever.
- Logs carry notification type + counts + reason only.

## Owner: enable sending (server)

1. Create/select a Firebase project and enable Cloud Messaging.
2. Project settings → Service accounts → generate a private key JSON.
   Treat it as a secret: never commit it, never paste it in chat.
3. Set these where the API runs (all three, or sending stays off):
   - `FCM_PROJECT_ID` — the project id
   - `FCM_SERVICE_ACCOUNT_EMAIL` — `client_email` from the JSON
   - `FCM_PRIVATE_KEY` — `private_key` from the JSON (escaped `\n`
     sequences are accepted)
4. Redeploy, sign in on a device with a registered token, trigger a
   notification (e.g. apply to a job from a second account), and
   confirm delivery plus the `push attempt` log line.

`DEVICE_TOKEN_ENCRYPTION_KEY` must also be set (already required for
registration); rotating it makes stored tokens undecryptable.

## Clients and the web gap

Client registration is the separate client slice (#112,
`docs/push-client.md`): consent-first opt-in, register on sign-in,
unregister on sign-out. Token formats differ by platform, and
`tokensForUser` returns `{ token, platform }` pairs so the sender
can tell them apart:

- `android` / `ios`: FCM registration tokens — sent by this sender
  once the credentials above are set and the Firebase client config
  (`google-services.json` / `GoogleService-Info.plist` + APNs) lands.
- `web`: Web Push subscription JSON. The VAPID web sender is **not
  built yet**: web targets are skipped and logged as `unsupported`,
  never deleted and never counted as sent. Building it needs a
  VAPID key pair (public key to the web build as
  `VITE_VAPID_PUBLIC_KEY`, private key only in server secrets).

Until the owner setup above is done, both clients say push is not
set up yet and no push is promised to users.
