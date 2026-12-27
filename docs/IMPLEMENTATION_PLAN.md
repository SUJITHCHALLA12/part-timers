# Implementation plan — HISTORICAL (superseded)

> Superseded by `docs/implementation/` (phase-wise plan + status table).
> Kept for history: this was the landing-page plan behind PR #11. The
> vanilla landing it describes was replaced by the React site in PR #17,
> and its "Phase 1-4" numbering is NOT the phase numbering in
> `docs/implementation/`. Do not execute from this file.

Verified: `apps/web/index.html` vanilla app, Node/Express/SQLite API in `services/api/server.js` serves `apps/web`. Auth: `POST /api/otp/send`, `POST /api/otp/verify`, token in `localStorage.wc_token`. Jobs fields: `title, cat, pay, when, place, desc, status, byName`. Categories from `CATS` in index.html. No `featured` field exists — featured = latest open jobs.

## Phase 1 — Landing + OTP modal (this PR)
- Scope: hero, keyword + location search, category chips, how-it-works, featured (latest open) jobs, worker/employer CTAs; guests browse, OTP login is a `<dialog>` modal, not the opening screen; intent (find/post) resumes after login.
- Files: `apps/web/landing.js`, `apps/web/landing.css`, 2 lines in `apps/web/index.html`, `GET /api/jobs/public` in `services/api/server.js` (open jobs, safe fields only — no phone/owner; existing `/api/jobs` needs auth).
- Acceptance: guest sees landing; search/chips filter; empty state has CTA; modal OTP works; signed-in app unchanged; 320px and desktop layouts.
- Risks: public endpoint exposes job title/place/pay — intended for browsing; rate-limit later.

## Phase 2 — Wire guest search deeper
- Scope: server-side `?q=&place=&cat=` on public endpoint, pagination, job detail view, shareable URLs.
- Acceptance: filters match DB; no phone fields in any guest response (test).

## Phase 3 — Worker/employer flows polish
- Scope: apply from landing after login returns to that job; employer post flow prefill; profile completion prompts. Reuse existing `/api/jobs`, `/api/mine`, `/api/applied`, apply/withdraw, `GET/PUT /api/me`.
- Acceptance: apply appears in My applications; withdraw reverses; employer sees applicants.

## Phase 4 — Polish and verification
- Scope: accessibility (focus trap/return, aria, contrast), loading/error states, Lighthouse, real-device test, remove dev OTP in production, SMS provider config.
- Acceptance: keyboard-only login + apply; recorded Lighthouse score.
