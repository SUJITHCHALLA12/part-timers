# Payment details (pre-launch)

Payments are not live and no payment provider is chosen yet. This slice
only lets users save masked payment details so payout/billing setup is
ready when payments launch. Nothing is charged or paid out, and the UI
says so. Fee amounts are not final (the worker-fee decision is still
open), so no screen promises a fee.

## What is stored (migration 0012)

- `payout_methods`: type (`upi`/`bank`), holder name, masked display
  value, IFSC + last-4 for bank, default flag, verification status
  (`pending` until a provider verifies), nullable `provider_token`.
- `employer_billing_profiles`: billing name, masked GSTIN,
  verification status.

## What is never stored

- Full bank account numbers and card numbers are never accepted by the
  API (strict schemas reject unknown fields). At payout launch they
  will be entered on the payment provider's own screen and only a
  provider token kept.
- UPI ids and GSTINs are stored masked plus a keyed HMAC-SHA256
  fingerprint (duplicate detection, keyed by `PAYMENT_HASH_SECRET`,
  min 32 chars; UPI/GSTIN saves fail closed without it), never in
  full, so a database leak cannot be brute-forced offline against
  candidate handles. Reads return masked values only; the user
  re-confirms the full value with the provider at launch. If a future
  flow must retain a full handle server-side, encrypt it with
  AES-256-GCM under a dedicated key env var and keep reads masked —
  do not add a plaintext column.

## API

- `GET /api/v1/me/payout-methods` — methods (masked), billing profile,
  `payments_status: "coming_soon"`.
- `PUT /api/v1/me/payout-methods` — UPI or bank-last4 + IFSC.
- `DELETE /api/v1/me/payout-methods/:id` — owner only.
- `PUT|DELETE /api/v1/me/billing-profile` — billing name + optional
  GSTIN. Omitting `gstin` preserves the saved one; send
  `clear_gstin: true` to remove it.

At most 10 payout methods per user (the read limit). Re-saving a
method without `is_default` keeps its default flag; deleting the
default promotes the oldest remaining method. Payment writes require
an active account, so a token issued before account deletion cannot
recreate payment data.

Account deletion removes payout methods and the billing profile in the
same transaction.

## Before merging

Run migration `0012_payment_details.sql` on every database the API can
reach and record it in `schema_migrations`, before this code serves
traffic. The migration is idempotent, but the tables must exist. Set
`PAYMENT_HASH_SECRET` (min 32 chars) wherever the API runs; do not
rotate it casually, or duplicate detection for already-saved handles
stops matching. Rows saved before keyed fingerprints upgrade to the
keyed form when the user re-saves the same handle.
