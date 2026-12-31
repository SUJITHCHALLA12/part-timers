# Profile and job data design

What Part-Timers asks workers, employers and job posts for — and what
it deliberately never asks. Adapted from marketplace practice
(skills, certificates, education, experience) to location-first,
in-person part-time work in India. This is not a remote-freelancing
profile: no portfolio, bidding, proposal history, paid credits,
headline/long overview, global timezone, public earnings, skill
tests, seller levels, or mandatory photo/degree/CV.

Status: design record, 29 Dec 2026. Profiles v1 (#55) already
implements the worker/employer gates marked "v1" below. Items marked
"next" are the gap list, in dependency order. Legal specifics
(data-protection commencement dates, identity-document storage
rules) are **not asserted here** — verify against primary sources
before building on them.

## Principles

1. **Progressive profiling.** Signup is phone + intent + 18+
   confirmation. Everything else is asked at the moment it unlocks
   an action (apply gate, post gate), never as a wall.
2. **Privacy-minimal.** Collect the least precise version that does
   the job: locality + pincode, not home address; a verification
   badge, not a document image; a distance band, not coordinates.
3. **Visibility tiers.** Every field is one of: public (guest),
   counterpart (the other party, pre-hire), hire-only (after an
   accepted offer), or private (never shown to another user).
4. **18+ only.** Adult confirmation at signup (v1); date of birth, if
   ever collected for age assurance, is private and never public.
5. **Consent is versioned** (next): store which privacy/terms
   version each user accepted and when, so policy changes can
   re-prompt instead of silently applying.

## Worker data

| Tier | Fields |
|---|---|
| Signup (v1) | Phone (WhatsApp OTP), first name, intent (work/hire/both), 18+ confirmation, preferred language |
| Apply gate (v1) | Categories (1–5, shared taxonomy), languages, availability grid, experience level, locality + pincode |
| Optional (v1) | Skills (fixed list, max 10), about (160 chars), education, expected daily pay, travel radius, two-wheeler / smartphone / driving-licence flags |
| Optional (next) | Certificate badges (name + expiry, **badge only — no file upload**), student status, intro line, emergency contact (private, hire-only reveal), photo (hire-only, never a gate) |

Visibility: public/counterpart profile shows first name, locality,
categories, languages, skills, experience, about, education,
availability, rating summary. Expected pay is private (ranking fit
only, never shown to employers). Phone, pincode, exact location and
emergency contact are hire-only or private, never public.

## Employer data

| Tier | Fields |
|---|---|
| Signup (v1) | Phone, contact name, intent |
| Post gate (v1) | Employer type (individual/household/business/event), public name, locality, safety declaration |
| Optional (v1) | Business category, about (300 chars) |
| Optional (next) | Business registration badge (badge only, no number stored publicly), premises photo (hire-only) |
| Conditional (next) | Food businesses: licence badge; home employers (domestic work, tutoring): extra verification step before first hire |

Visibility: public employer profile shows public name, type,
category, locality, contact first name, about, safety declaration,
rating. Exact work address is hire-only. Phone is hire-only.

## Job post data

| Tier | Fields |
|---|---|
| Gate (v1, partly) | Title, category (shared taxonomy), description/duties, pay amount + period, area + location, headcount |
| Gate (next) | Date or recurrence, apply-by date, pay method (e.g. cash/UPI) |
| Gate (v2) | Shift start/end time (local HH:MM; end earlier than start = ends next day) and pay timing (`end_of_shift`/`daily`/`weekly`/`monthly`/`on_completion`) are mandatory on every new post; posts from before v2 keep nulls and an edit may omit them (grandfathered) or fill them in. Title/description must not contain phone numbers, emails or messaging/payment handles — contact is revealed only after an accepted offer |
| Optional (next) | Requirements, languages needed, physical demands, night shift flag, meals/transport provided, what to bring, supervisor name (hire-only) |

Exact address and supervisor contact are hire-only; guests and
applicants see area + distance band only.

## Category-conditional data

Ask only when the category needs it, store a badge/flag, not a
document:

- **Driving:** licence class + expiry, badge only (v1 flag exists).
- **Food/cooking:** medical-fitness validity + expiry, no diagnoses.
- **Trade work:** certificate badge (name + issuer + expiry).
- **Tutoring / domestic / care:** identity/police-verification badge
  only; consider excluding from the pilot until verification exists.
- **Warehouse/construction:** lifting and night-shift acknowledgement
  (yes/no), no medical history.

## Never collect

- Government identity numbers or images (including Aadhaar), PAN or
  bank details until a payments feature legally requires them.
- Caste, religion, marital status, pregnancy, medical history.
- Gender in the MVP (discrimination risk in applicant review;
  revisit only with hire-only visibility for home jobs).
- Contacts, SMS/call logs, background location.
- Employer fees or deposits from workers — banned, and reportable
  as fraud.

Never public, even if collected: date of birth, phone, exact
coordinates/address, verification artefacts, emergency contact,
expected pay, report contents.

## Matching (design target)

Hard filters first (category, area/radius band, availability
overlap, 18+, not blocked), then a transparent ranking: availability
fit, distance band, skills, pay fit, languages, reliability
(completed jobs + ratings, weighted only once there is data),
experience. Never rank on name, gender, religion, caste, photo,
college, or pincode affluence. Show the reason ("Free evenings ·
within 2 km · Hindi") rather than a score.

## Gap list (next, dependency order)

1. Consent versioning on signup/profile gates.
2. Job post v2 (partly done): mandatory shift start/end + pay
   timing on new posts and the contact-detail filter in free text
   (phone/handle patterns, including spelled-out numerals) are in
   the API; still next are mandatory date/recurrence, pay method
   and apply-by.
3. Certificate/licence badges (name + expiry, no files).
4. Account deletion + report review tooling (reports already land
   as open rows from #55).
5. In-app notifications, then push.
6. Saved jobs backend (local stub today).
