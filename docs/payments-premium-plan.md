# Payments + Premium — implementation plan

Status: **plan only, nothing built** (27 Dec 2026). Owner decisions:
no cash option, 10% commission split 5% client + 5% worker, premium plans like Fiverr/Upwork/LinkedIn.
Source discussion: https://claude.ai/chat/52d30cbc-5703-3aba-add0-bad705d1acbb
Note: AGENTS.md pinned decision says "Razorpay later, only after hiring
is proven" — this plan proposes Cashfree first; that pin changes only
when the owner records it in docs/decisions.md after written terms.
Provider, tax and legal claims below must be verified in writing with the
provider / a CA / a lawyer before any build or launch — do not treat this
doc as approval, pricing confirmation, or legal advice.

## Why in-app payment only

If employer and worker settle in cash, the platform earns nothing and has
no proof of work, no dispute lever, and no trust signal. All job money
flows through the app; the platform keeps a small commission and releases
the rest to the worker. Play Store itself pays nothing for installs or
users — revenue is commission + premium + ads, all inside the app.

## Provider choice

- **First choice: Cashfree Easy Split** (marketplace split payments),
  **subject to written approval** for our use case, volumes and payout
  model before integration. Get eligibility, fees, settlement timing,
  hold/escrow-like behaviour, refund and dispute terms in writing.
- **Razorpay Route** noted as requiring higher turnover (discussion noted
  >₹40L) — re-verify current eligibility before ruling it in or out.
- Never hold customer money in our own bank account / wallet without the
  required licence: use the provider's split/escrow-style product so
  funds sit with the regulated provider until release.
- Fallback if split approval fails: delay payments, launch hiring-only,
  revisit. Do not improvise with personal UPI collection.

## Commission maths (10% total, split both sides)

Owner decision (27 Dec 2026): start at **10% total, split 5% client +
5% worker** — neither side bears it all, so small-paid jobs stay viable.
The earlier 3% idea was dropped: at 3% incl. GST, gateway/payout fees
(~₹26 on a ₹1,000 job) left only ~₹4. 10% is in line with marketplace
norms (e.g. Upwork-style take rates); revisit only with real volume/fee
data and notice to users.

How it works on job wage W: client pays W + 5%, worker receives
W − 5%, platform commission = 10% of W (including GST, draft).

| Job wage | Client pays (+5%) | Worker receives (−5%) | Platform (10%) |
|---|---|---|---|
| ₹200 | ₹210 | ₹190 | ₹20 |
| ₹500 | ₹525 | ₹475 | ₹50 |
| ₹1,000 | ₹1,050 | ₹950 | ₹100 |

On ₹1,000: gateway/payout fees approx. ~₹27 on ₹1,050 charged, so
platform keeps ~₹73 before support/compliance costs. Both amounts are
shown upfront — client sees total to pay, worker sees exact take-home
before applying. No hidden deduction at payout.

Still to decide (owner call, before build): 10% incl. GST vs plus GST,
and a minimum commission floor so tiny jobs are not loss-making.

Recompute with the provider's actual written fee schedule (UPI, cards,
netbanking, payout/IMPS/UPI-out, refunds, chargebacks) before locking.

## Job payment flow

1. Employer posts job with pay amount; worker applies; employer hires.
2. **Employer prepays by UPI** (cards/netbanking optional later) into the
   provider split/hold before work starts. No prepay, no confirmed hire.
3. Worker **checks in** at start and **checks out** at end with a one-time
   code shown/confirmed by the employer (OTP check-in/out), plus
   timestamps and coarse location. This is the proof-of-work record.
4. On check-out (or employer confirms completion), release is scheduled;
   **auto-release after 24h** if employer does not raise a dispute.
5. Provider splits: worker payout to verified bank/UPI, platform
   commission (5% client + 5% worker) to platform account. Worker sees wage, 5% deduction and
   payout status in-app; employer sees receipt/invoice.
6. Ratings unlock after release.

Edge cases: employer no-show / job cancelled before start → full refund;
worker no-show → refund minus any agreed cancellation fee (decide);
partial work → partial release by agreement or dispute outcome; extra
hours → employer tops up before release, never cash side-payment prompts.

## Refunds and disputes

- Dispute window: 24h after check-out (same window as auto-release hold).
- Either party raises dispute with reason + evidence (chat, photos,
  check-in/out record). Funds stay held with provider while open.
- Support decides: full release, partial split, or refund. Decision,
  reason and amounts recorded in the ledger; both parties notified.
- Refunds go back to original payment method via provider; timelines and
  fee non-refundability stated upfront in terms.
- Repeat disputes / fraud signals feed trust score, limits and bans.
- Chargebacks: provider process; keep check-in/out + agreement evidence
  exportable per transaction.

## Premium plans (Pro)

Digital subscriptions, monthly/annual, like Fiverr/Upwork/LinkedIn Pro.
Prices are starting points to test, not final:

| Plan | Monthly | Annual | Perks (draft) |
|---|---|---|---|
| Worker Pro | ₹149 | ₹1,199 | Priority in nearby results, Pro badge, more active applications, early job alerts, profile analytics |
| Employer Pro | ₹499 | ₹4,499 | Featured job posts, more active posts, worker shortlist tools, priority support, hiring analytics |

Rules: free tier stays genuinely usable (premium = visibility/tools, not
pay-to-work); no perk may promise jobs or income; cancel anytime,
access till period end; price changes only for new periods with notice.

## Play Billing and ads

- **Play Billing only for digital goods**: premium subscriptions bought
  in the Android app must use Google Play Billing (Google's cut applies;
  verify current % and subscription rules). Job payments for real-world
  in-person work are physical services — use the payment provider, not
  Play Billing. Verify this boundary against current Play policy before
  launch; website premium checkout via provider must not be steered to
  from inside the app in ways Play policy forbids.
- **AdMob** ads for free users (banner/native, never during payment,
  check-in/out or dispute flows); premium removes ads. Consent/privacy
  (UMP), data-safety form and ad content controls required. Ads are
  secondary revenue; commission + premium are primary.

## Data model (draft)

Money in paise (integer), timestamps UTC, IDs UUID, append-only ledger.

- `payment_orders` — job, employer, amount_paise, commission_paise,
  client_commission_paise, worker_commission_paise, status (created/paid/held/released/refunded/
  disputed/failed), provider, provider_order_id, idempotency_key.
- `payouts` — order, worker, amount_paise, destination (masked),
  provider_payout_id, status, released_at.
- `ledger_entries` — order, account (employer/worker/platform/fees/
  refunds), debit/credit paise, reason, created_at. Never update/delete;
  corrections are new entries. Ledger must balance per order.
- `work_sessions` — job, worker, check_in_at, check_out_at, code
  verified flags, coarse location, dispute deadline.
- `disputes` — order, raised_by, reason, evidence refs, status,
  resolution, resolved_by/at.
- `subscriptions` — user, plan (worker_pro/employer_pro), period,
  source (play_billing/web), provider_ref, status, current_period_end.
- `kyc_profiles` — user, type, status, provider ref; store minimum,
  never raw documents in our DB if provider vaults them.

## APIs and webhooks (draft)

- `POST /api/v1/jobs/:id/pay` — create order (employer, idempotent).
- `POST /api/v1/work-sessions/:id/check-in|check-out` — OTP verified.
- `POST /api/v1/orders/:id/dispute`, `GET /api/v1/orders/:id`.
- `GET /api/v1/me/payouts`, `GET /api/v1/me/subscription`.
- Provider webhooks: payment success/failure, split/payout status,
  refund status, dispute/chargeback — signature-verified, idempotent,
  stored raw then processed; never trust client-side success alone.
- Play Billing: server-side purchase verification + RTDN notifications
  for renewals/cancels/refunds.
- Reconciliation job: daily provider report vs ledger; alert on mismatch.

## KYC, tax, legal — verify before build

- Business registration, current account, PAN/GST as applicable;
  provider onboarding KYC for platform and for worker payouts (bank/UPI
  name match, PAN where required).
- GST on commission + premium; invoicing to employer, TDS/TCS treatment
  of payouts, worker income reporting — CA to confirm in writing.
- Terms: no-cash rule, commission, refunds, disputes, cancellation,
  liability, worker classification (platform ≠ employer) — lawyer review.
- Privacy: payment data stays with provider; we store refs + masked
  details only; data-safety/privacy policy updated before launch.

## Phases and rough costs

1. **Verify** (no code): provider written approval + fee schedule, CA/
   lawyer checks, Play policy check. Cost: professional fees only.
2. **Payments MVP**: prepay + hold + check-in/out + 24h release +
   refunds, sandbox then small live pilot in launch area.
3. **Disputes + ledger hardening**: support tooling, reconciliation.
4. **Premium**: Play Billing subscriptions + perks gating; web later.
5. **Ads**: AdMob for free tier after retention is proven.

Running costs to budget: gateway/payout fees per job, Play Billing cut
on premium, support time for disputes, accounting/compliance.

## Open decisions (owner)

- Commission variant: 5%+5% incl. GST vs +GST vs floor.
- Cancellation/no-show fees; dispute window length (24h proposed).
- Premium prices and exact perks; free-tier limits.
- Provider final pick after written terms; launch area pilot size.
- Who owns dispute support and payout failures.
