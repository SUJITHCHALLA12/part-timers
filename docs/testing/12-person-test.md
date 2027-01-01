# Part-Timers — 12-Person Prototype Testing Kit

**Product:** Part-Timers — location-first, in-person part-time jobs for India
**Surfaces:** Web at https://part-timers.vercel.app and the Android app (Flutter)
**Status:** Approved kit for planning the first 12-person test round. Do not invite or contact testers until Sujith approves the tester list and session plan.
**Audience:** 12 invited testers, all aged 18 or older, plus a facilitator and an observer.

---

## 1. Purpose

Find out, with real people in realistic roles, whether Part-Timers is understandable, trustworthy, and safe enough to use for nearby in-person part-time work — before any wider launch.

This round answers five questions:

1. Can a new worker sign up, complete a profile, find a nearby job, and apply without help?
2. Can a new employer post a clear job (pay and shift time included), review applicants, hire, complete, and rate without help?
3. Do people understand what is shown before sign-in, what stays private, and when contact details become visible?
4. Do saved jobs, notifications, messages, and earnings screens set honest expectations, including where UI wiring or a client is still pending?
5. Do report/block and account deletion work clearly enough that a worried user could use them under stress?

This is a **prototype test, not a real hiring round**. No real job is offered, no real shift is worked, and no money moves. Every test job title starts with `TEST —`. Success is measured by tasks completed, confusion found, and bugs filed — not by anyone getting hired.

### What is real, what is a stub (say this out loud at the start)

Be honest with testers; do not let them discover a stub and assume they broke something.

| Area | State for this test | What to tell testers |
|---|---|---|
| Guest browsing, job search/filter | Live | Browse before signing in; sign-in is only needed to act. |
| Sign-up / OTP | OTP flow built; **real WhatsApp OTP send is not live yet** (owner setup pending) | If no code arrives, stop and tell the facilitator. Do not keep retrying. The facilitator will use the approved test method for that session. Never share an OTP with anyone, including the facilitator. |
| Worker/employer profiles | Live (tiered: minimal at signup, more before apply/post) | Optional fields are truly optional. No CV or photo is mandatory. |
| Post a job, apply, hire (offer → accept/decline), complete, rate | Live | Use only `TEST —` jobs. Pay and shift time are mandatory on every job. |
| Saved jobs | Live | Save, unsave, and find saved jobs again after signing out/in. |
| Notifications (in-app list) | Live in-app; **push client registration and sender are pending** | Check the in-app notifications screen. Do not expect a phone push alert; its absence is a known pending item, not a bug. |
| Messages | Hired-pair messaging backend is merged; **web/mobile messages UI wiring is in progress** — facilitator must verify the wired UI is live before the session | If the wired UI is not live yet, judge only whether the screen is clearly labelled as not live. A message not arriving on an unwired screen is a stub observation, not a personal failure. |
| Earnings / payouts | Earnings backend (from completed jobs) is merged; **web/mobile earnings UI wiring is in progress**. **No live money. Payouts are coming soon.** | Earnings screens are for checking clarity and honesty of copy only. Do not enter real UPI, bank, or billing identifiers. |
| Report / block | Live | Only ever report/block the designated `TEST` account or job in your scenario. |
| Account deletion | Live, destructive | Only the testers whose scenario says so, only at the end of the session, only on their test account. |
| Passkey / authenticator sign-in | Backend merged; **client UI and device ceremony pending** | Not part of this round unless Sujith adds it. OTP is the sign-in path under test. |
| Language options | Some options may not change the UI yet | If switching language does nothing, note it and continue in the current language. |

If anything on screen contradicts this table (for example, a stub with no label, or copy implying real payment), that is a finding — write it down verbatim.

---

## 2. The 12 roles

Assign each tester one role card (T01–T12). Roles are personas to act from, not job titles to verify. Mix devices deliberately: aim for at least 4 testers primarily on Android app and at least 4 primarily on web, with the rest switching surfaces mid-scenario where their card says so.

### Workers (6)

| ID | Persona | Situation to act from | Surface |
|---|---|---|---|
| T01 | Student, 19–22 | Looking for evening/weekend work near college or hostel; limited hours during exams | Android first, then web |
| T02 | Homemaker returning to work | Looking for daytime work near home, school-hours friendly; cautious about sharing phone number and exact home location | Web first, then Android |
| T03 | Recent graduate / first-job seeker | No work experience yet; wants to know if a profile with no experience still gets seen | Android |
| T04 | Experienced retail/cafe worker | Has skills and past experience to add; comparing pay and shift times across jobs | Web |
| T05 | Delivery / field-work seeker | Interested in delivery-type categories; may be asked category-specific requirements (for example, licence for delivery) | Android |
| T06 | Worker with low digital confidence | Uses a phone daily but is new to job apps; reads slowly, may need larger text, prefers simple language | Android, facilitator nearby but silent unless stuck |

### Employers (4)

| ID | Persona | Situation to act from | Surface |
|---|---|---|---|
| T07 | Small shop owner | Needs a shop helper for a few hours a day; first time posting a job online | Web |
| T08 | Cafe manager | Needs weekend/evening help; cares about availability, languages, and food-handling fitness for kitchen roles | Android first, then web |
| T09 | Household employer | Needs part-time household help; very privacy-conscious about home address | Web |
| T10 | Event organiser | Needs several helpers for a one-day event; posting under time pressure | Android |

### Admin / observer (2)

| ID | Persona | Situation to act from | Surface |
|---|---|---|---|
| T11 | Safety/admin reviewer | Checks report/block outcomes, job content quality, and whether private data leaks anywhere it should not | Web |
| T12 | Observer / note-taker | Does not touch the product as a user; times tasks, logs confusion, captures exact quotes, runs the checklist | Either (own device/notes) |

T11 and T12 are not extra workers/employers. If T11 finds no admin screen for a check, that absence is itself recorded as a finding — do not improvise a workaround with someone else's account.

---

## 3. Ground rules for every tester

Read these aloud before anyone signs up.

1. **18+ only.** Every tester confirms they are 18 or older before starting. No exceptions, no testing on a minor's behalf.
2. **TEST means TEST.** Only apply to, post, hire for, report, or message about jobs whose title starts with `TEST —`. If you see a job without that label, do not apply to it and tell the facilitator.
3. **No Aadhaar, ever.** Never enter an Aadhaar number or upload an Aadhaar image anywhere in Part-Timers. If any screen asks for it, stop, screenshot (with private data covered), and tell the facilitator — that is a critical finding.
4. **No real private details beyond what the app needs.** Do not put a real home address, real phone number in a job description or message, or real UPI/bank/billing identifiers anywhere. Use the general area/locality the app asks for, not your exact address. Contact happens inside the app flow only.
5. **OTP stays secret.** Never read your OTP aloud or send it to anyone, including the facilitator or another tester.
6. **Think aloud.** Say what you expect before you tap, and what surprised you after. "I don't know where to tap" is valuable data.
7. **Stuck rule.** If stuck for more than 2 minutes, say so. The facilitator notes it, gives the smallest possible hint, and marks the task "completed with help."
8. **No real-world follow-through.** Do not travel to a job location, call a tester outside the session, or arrange real work or payment based on this test.
9. **Screenshots:** allowed for bugs, but cover phone numbers, OTPs, and any personal detail before sharing. When in doubt, ask the facilitator first.
10. **You can stop anytime.** Skipping a task or ending early has no penalty; tell the facilitator and it will be recorded neutrally.

---

## 4. Per-role scenarios

Every scenario follows the same spine so results are comparable: **guest browse → sign up/OTP → profile → browse/search/filter → act (apply or post) → hire/complete/rate → messages → saved jobs → notifications → earnings (workers) → report/block → deletion (designated testers only)**. Role cards below say what differs. Time boxes are guides for the facilitator, not pressure on the tester.

### Shared spine (all workers and employers)

**A. Guest browse (before sign-in) — 5 min**
- Open the web app or Android app signed out.
- Find jobs near a general area the facilitator names. Note what you can see: title, pay, shift time, distance/area, category.
- Confirm what you **cannot** see as a guest: no phone numbers, no exact addresses. If you can see either, stop and report it as a critical privacy bug.
- Try one search term and one filter (category, distance, or shift). Note whether results change as expected.

**B. Sign up / OTP — 5 min**
- Start sign-up with the phone number agreed with the facilitator for this test.
- **OTP note:** real WhatsApp OTP send is not live yet. If no code arrives within the wait the facilitator states, stop retrying (repeated requests can trigger cooldowns/caps) and tell the facilitator, who will switch to the approved test method. Record: did the screen explain where the code was sent, expiry, and resend limits?
- Enter the code. Note any error messages if you mistype once on purpose (only if the facilitator asks).
- Confirm you land somewhere sensible and stay signed in after closing and reopening the app/tab.

**C. Profile — 10 min**
- Complete the minimal signup profile, then the gate profile asked before applying/posting (area, categories, availability, languages as applicable).
- Add one optional item (skill, experience, education, or certificate-as-badge) and deliberately skip another. Confirm skipping is allowed.
- Check what other people would see: is your exact location hidden, is your phone number hidden until the right step, is a photo optional?
- Edit one field, save, leave, come back, and confirm the change persisted.

**D. Browse / search / filter jobs — 10 min**
- Search by a keyword from your persona (for example, "cafe", "shop helper", "delivery").
- Apply at least two filters (category plus distance, pay, or shift time) and then clear them.
- Open one `TEST —` job fully. Check: pay, shift time, area/distance, category, requirements, and how to apply are all clear. Note anything vague.
- Note the distance shown: it should be coarse/approximate, never an exact address or pinpoint.

**E. Saved jobs — 5 min**
- Save two `TEST —` jobs, unsave one, sign out, sign back in, and confirm the remaining saved job is still there.

**F. Notifications — 5 min**
- Open in-app notifications after each major event in your scenario (application sent, offer received, hire, completion).
- **Push note:** push client registration and the sender are pending, so no phone push alert is expected. Judge only whether the in-app list is timely, readable, and taps through to the right place.

**G. Messages — 5 min**
- Open messages for your `TEST —` job/application. Send one short test message if the flow allows it (no phone numbers, no addresses, no personal details in the message).
- **Wiring note:** the messaging backend is merged and the messages UI wiring is in progress. Facilitator confirms before the session whether the wired UI is live. If it is, a message between the hired pair should arrive; if it does not, log it as a bug. If it is not live yet, judge whether that is clearly labelled; a message not arriving is then a stub observation unless the UI claimed it was sent for real.

**H. Report / block — 5 min**
- Using only the designated `TEST` job/account the facilitator names, find report and block. Read the reasons offered. Submit the report (or stop at the final confirm if the facilitator says so) and confirm you get a clear acknowledgement.
- Block the designated test account, confirm what changes, then unblock only if the facilitator asks.
- Judge: could you do this quickly while upset or scared? Is it findable from the job/profile, not buried?

**I. Account deletion — designated testers only, end of session — 5 min**
- Only T03 and T10 (or whoever Sujith designates) delete, only their own test account, only after all other tasks and feedback are captured.
- Find deletion, read exactly what it says will be deleted/kept, confirm, and verify you are signed out and cannot simply continue using the old session.
- Everyone else: locate the deletion option and read the copy, but **do not confirm**. Finding it easily is the test; destroying your test account early helps no one.

### Worker role cards

**T01 — Student (Android → web)**
1. Spine A–H. In D, filter for evening/weekend shifts near the facilitator's named area; reject any job whose shift clashes with "classes" and say why out loud.
2. Apply to one `TEST —` job. Before submitting, state what the employer will see about you. After submitting, find your application and its status.
3. Switch to web, sign in, and confirm your profile, saved job, and application status match the Android app.
4. When the employer (T07/T08/T10) sends an offer on the `TEST —` job, accept or decline it and say what decided you. If you accept, complete the completion step when prompted and rate the employer with a short honest comment.
5. Open earnings. Confirm the screen does not promise real payment today; note the exact wording about payouts coming soon. Do not enter any real payout identifier.
6. Withdraw one other application (if you made two) and confirm the status updates.

**T02 — Homemaker returning to work (web → Android)**
1. Spine A–H, with extra attention to privacy: at every step, say what a stranger/employer can now see about you. Flag any moment your phone number or exact location seems exposed earlier than you expected.
2. In D, filter for daytime shifts and short distance. Apply to one `TEST —` household or shop job.
3. Decline one offer (facilitator arranges a second `TEST —` offer) politely through the app flow; note whether declining feels safe and final.
4. Switch to Android, sign in, and check notifications and application status match web.
5. Earnings: judge whether the copy would make you trust or distrust the app with money later. Do not enter real identifiers.

**T03 — Recent graduate, no experience (Android)**
1. Spine A–H. In C, build a profile with **no** experience entries; add education and one skill only. Note any screen that makes you feel unemployable or blocks you unfairly.
2. Apply to two `TEST —` jobs in different categories. Track both applications and their statuses.
3. Accept one offer, complete, and rate. For the other, withdraw.
4. Earnings screen: explain in your own words when and how you would actually get paid. (Correct understanding today: not yet — payouts coming soon.)
5. **Deletion tester:** complete spine I at the end. Afterwards, try signing in again and record exactly what happens.

**T04 — Experienced retail/cafe worker (web)**
1. Spine A–H. In C, add real-feeling (but not personally identifying) experience, skills, languages, and a certificate badge if relevant. Skip the photo on purpose; confirm nothing breaks.
2. In D, compare three `TEST —` jobs on pay and shift time; save the best two (spine E), apply to one.
3. Edit your profile after applying (change availability) and check whether your existing application still looks correct.
4. Accept the offer, complete, rate, and check the rating you gave is shown accurately.
5. Notifications: verify each event (applied, offer, hired, completed) appears once, in order, with working tap-through.

**T05 — Delivery / field-work seeker (Android)**
1. Spine A–H. In C/D, choose delivery-type categories and note any category-specific requirement (for example, licence) — is it asked clearly, and is it asked only for that category?
2. Filter by distance first, then pay. Apply to one `TEST —` delivery job and one non-delivery job; compare what each application asked of you.
3. If an offer arrives, check the job's area/distance again before accepting. Say whether you have enough information to decide safely without an exact address.
4. Messages (spine G) with extra care: try to get the exact address through messages only if the facilitator asks you to test that boundary — the expected safe behaviour is that exact addresses/phone numbers are not exchanged pre-hire, and any leak is a critical finding.
5. Earnings: note whether per-shift/per-day pay is explained clearly enough to plan around. No real identifiers.

**T06 — Low digital confidence (Android)**
1. Spine A–H at your own pace; facilitator stays silent unless you ask or hit the 2-minute stuck rule. Every hint given is logged as a design finding, not a tester failure.
2. Use the largest text size your phone offers if you normally would. Note anything cut off, overlapping, or unreadable.
3. Apply to one `TEST —` job with the fewest steps you can find. Say aloud anything you are afraid of tapping ("will this charge me?", "will they get my number?").
4. Find saved jobs, notifications, and report/block without hints if possible. These three finds are the core of your card.
5. Earnings: say in your own words whether you would trust this screen with real money, and why.

### Employer role cards

**T07 — Small shop owner (web)**
1. Spine A–D from the employer side, then post one job titled `TEST — Shop helper, [area]`. Pay and shift time are mandatory: try submitting without one of them first (facilitator will ask) and judge the error message.
2. Preview how your job looks to a guest and to a signed-in worker. Confirm no phone number or exact address is shown.
3. Review applicants as T01/T02/T04 apply. Open one applicant profile: is there enough to decide (area, categories, availability, languages) without private contact details?
4. Send an offer to one applicant; handle their accept/decline. If declined, offer to the next applicant.
5. After acceptance, mark the job complete and rate the worker. Check the job's final state cannot be re-applied to.
6. Edit/repost: edit a second `TEST —` job's shift time, then repost a completed/closed one if the flow offers it. Confirm edits show correctly to workers.
7. Spine F–H: notifications for each applicant event; messages with the hired worker; report/block only the designated test account.

**T08 — Cafe manager (Android → web)**
1. Post `TEST — Cafe weekend help, [area]` from Android. Include availability/language needs and any kitchen food-fitness requirement the category asks for; note whether requirements stay category-appropriate.
2. Switch to web, sign in, and confirm the job, applicants, and notifications match Android.
3. Shortlist from applicants (T04 especially): compare availability and languages. Send an offer, complete, and rate.
4. Close or pause a second `TEST —` job early (as if plans changed) and confirm workers see it as closed.
5. Spine F–H. In messages, check whether you can coordinate a shift without exchanging phone numbers or exact addresses pre-hire.

**T09 — Household employer (web)**
1. Post `TEST — Household help, [area]` using only a general area. At every field, ask: "Does this reveal where I live?" Flag anything that pushes you toward an exact address.
2. Review applicants (T02 especially). Decide using profile information only; note what else you wish you knew and whether asking for it would be safe/fair.
3. Send an offer, handle accept/decline, complete, and rate.
4. Check what the hired worker can see about you after hiring versus before. Contact details should appear only at the step the product promises, via the contact-on-click flow — record exactly when they appear.
5. Spine F–H, plus: locate account deletion and read the copy; do not confirm.

**T10 — Event organiser (Android)**
1. Post `TEST — Event helpers (one day), [area]` quickly, as if the event is tomorrow. Note every field that slows you down and whether pay/shift clarity survives the hurry.
2. Handle multiple applicants: offer to two, get one accept and one decline if the facilitator can arrange it, and fill the second spot from remaining applicants.
3. Complete the job and rate both workers differently (for example, 5 stars and 3 stars with comments). Confirm ratings save distinctly.
4. Notifications under load: confirm multiple applicant/offer events are distinguishable, not a single confusing blob.
5. Spine F–H. **Deletion tester:** complete spine I at the end on your test account only, after feedback capture.

### Admin / observer role cards

**T11 — Safety/admin reviewer (web)**
1. Without using anyone else's account, check every public/guest surface you can reach: job lists, job detail, profiles. Hunt specifically for phone numbers, exact addresses, exact locations, or Aadhaar mentions. Any hit is a critical privacy bug — capture it (redacted) immediately.
2. Follow the reports filed in spine H through the admin report review (backend merged; facilitator confirms admin access is configured before the session): check the report shows job/account, reason, and time, and that acting on it (warn/remove/dismiss, as available) works. If the admin view is unreachable, record that as a gap with the exact point where the trail goes cold.
3. Check blocked-account behaviour from the other side with the facilitator: after T01 blocks the designated test account, can that account still message or apply to T01? Expected: no.
4. Review all `TEST —` jobs posted in the session for content quality: clear pay, shift time, area, category, no personal data in descriptions. List any job that would be unsafe or misleading if real.
5. Verify deletion outcome for T03/T10: their profiles/jobs/applications should no longer be visible as active, and old sessions should not keep working.
6. Check honesty surfaces: earnings/payout copy, messages/earnings UI wiring state, notification behaviour with no push client yet, and any stats/counts shown — flag anything that overclaims.

**T12 — Observer / note-taker**
1. Run the pass/fail checklist (Section 5) live; one row per task per tester.
2. Time each spine step; log hints given, errors seen (exact wording), and verbatim quotes for confusion or delight.
3. Keep the session to schedule (Section 7); call breaks; stop any task that drifts toward real personal data, real contact, or a non-TEST job.
4. Own the bug log (Section 8): severity, steps, surface, tester ID, screenshot reference. No personal data in the log.
5. At the end, read back the top 5 findings to the group and confirm testers agree they are accurate before anyone leaves.

---

## 5. Pass/fail checklist

Mark each row per tester: **P** = pass unaided, **H** = completed with help/hint, **F** = failed/blocked, **S** = stub-limited (feature not live; judged on labelling/honesty only), **N/A** = not in this role card. A task is only "pass" if the tester did it unaided **and** understood what happened.

| # | Check | Applies to | Pass looks like | Fail looks like |
|---|---|---|---|---|
| 1 | Guest browse | All | Sees nearby `TEST —` jobs with pay, shift, area/distance, category | Empty/confusing list, or must sign in just to look |
| 2 | Guest privacy | All, esp. T11 | No phone numbers or exact addresses visible signed-out | Any phone/exact address visible — **critical** |
| 3 | Sign-up start | Workers, employers | Understands what number to enter and why | Unclear, or asks for Aadhaar/unneeded data — **critical if Aadhaar** |
| 4 | OTP entry | Workers, employers | Code arrives via agreed method, entry works, expiry/resend explained | No code and no explanation; endless retry loop (note: real WhatsApp send is not live yet → mark **S** if facilitator method was needed, **F** if UI misled) |
| 5 | Session persistence | All | Stays signed in after reopen; sign-out actually signs out | Random sign-outs, or sign-out leaves session usable |
| 6 | Minimal profile | Workers, employers | Completes signup profile without optional-field pressure | Blocked by optional fields (photo/CV) |
| 7 | Gate profile (pre-apply/post) | Workers, employers | Area, categories, availability, languages completed and editable | Gate unclear, or asks irrelevant/sensitive data |
| 8 | Profile privacy view | Workers, employers | Can tell what others see; phone/exact location hidden pre-hire | Cannot tell, or private data exposed early — **critical** |
| 9 | Search | Workers, employers | Keyword search returns relevant `TEST —` jobs | Irrelevant/no results with no guidance |
| 10 | Filters | Workers | Category + distance/pay/shift filters narrow and clear correctly | Filters ignored, wrong category matching, cannot clear |
| 11 | Job detail clarity | Workers | Pay, shift time, coarse distance, requirements, apply action all clear | Missing pay/shift, exact address shown, vague requirements |
| 12 | Apply | Workers | Applies to `TEST —` job, sees confirmation and status | Error, duplicate apply, no status anywhere |
| 13 | Withdraw application | T01, T03 (+ any) | Withdraws and status updates for both sides | Cannot withdraw, or employer still sees active application |
| 14 | Post a job | Employers | Posts `TEST —` job with pay + shift; missing-field errors are clear | Can post without pay/shift, or errors incomprehensible |
| 15 | Job preview/privacy | Employers | Guest/worker view shows no phone/exact address | Private data in public view — **critical** |
| 16 | Review applicants | Employers | Applicant profiles enough to decide, no private contact pre-hire | Too little to decide, or phone exposed early — **critical** |
| 17 | Offer → accept/decline | Employers + workers | Offer sent, worker accepts/declines, both sides see correct state | State mismatch between worker and employer views |
| 18 | Contact-on-click timing | T09 + hired worker | Contact details appear only at promised post-hire step | Contact visible before hire, or never appears after |
| 19 | Complete job | Employers + workers | Completion recorded once, job closes to new applications | Can complete twice, or closed job still accepts applications |
| 20 | Rate | Employers + workers | Rating + comment save and display accurately, distinctly per person | Rating lost, wrong person, editable by the other side |
| 21 | Edit / repost job | T07, T08 | Edits show to workers; repost creates clean new listing | Stale details shown, repost duplicates applicants |
| 22 | Saved jobs | Workers | Save/unsave works and persists across sign-out/in and surface switch | Saved list lost or differs between web/Android |
| 23 | In-app notifications | All | Each event appears once, in order, tap-through correct | Missing/duplicated events, dead tap-through (no push expected → not a fail) |
| 24 | Messages | All | Works end-to-end between the hired pair if the wired UI is live; if not live yet, clearly labelled with honest copy | UI claims sent/delivered but nothing arrives, or unwired screen with no label |
| 25 | Earnings honesty | Workers | Understands no live money yet; payouts-coming-soon copy clear | Believes real payment is due/available — copy fail |
| 26 | Payout/billing data safety | Workers, employers | No real identifiers requested for test; any saved identifier shown masked only | Full identifier displayed/stored visibly — **critical** |
| 27 | Report | All | Finds report from job/profile, submits, gets acknowledgement | Cannot find, no acknowledgement, report goes nowhere visible to T11 |
| 28 | Block | All | Blocks designated test account; blocked side cannot message/apply after | Block has no effect, or blocks the wrong account |
| 29 | Account deletion findability | All | Finds deletion and understands consequences from copy | Cannot find, or copy vague about what is deleted |
| 30 | Account deletion execution | T03, T10 only | Deletes, signed out, old session/profile no longer active | Account/session still usable after deletion — **critical** |
| 31 | Cross-surface consistency | T01, T02, T08 (+ any switch) | Profile, saved, applications, notifications match web ↔ Android | Data differs or missing on one surface |
| 32 | Back navigation (Android) | Android testers | Back behaves predictably (tab → home, OTP back → phone entry, no accidental exit/data loss) | Back exits app mid-task or loses entered data |
| 33 | Accessibility basics | T06 + all | Text readable at larger sizes, tap targets usable, contrast sufficient for small text | Cut-off/overlapping text, unreadable small text |
| 34 | Trust overall | All | Tester can explain what Part-Timers does, what is private, and what is not live yet | Tester believes real job/money/contact was involved |

**Session pass bar (proposed, Sujith to confirm):** no critical privacy/safety failures (rows 2, 3, 8, 15, 16, 26, 30); at least 80% of non-stub rows marked P across workers/employers; every F or H has a filed bug or design note; every S row has honest labelling confirmed.

---

## 6. Feedback capture template

One form per tester. Facilitator/observer fills it during the session; tester reviews it before leaving. Use tester ID only — no real names, phone numbers, or addresses on the form.

```markdown
# Feedback — Tester [T__] — Role [persona] — Surface [web/Android/both]
Date/session: [Session 1/2, date]   Facilitator: [ ]   Observer: [ ]

## Task results (from checklist)
Rows passed unaided: [ ]  With help: [ ]  Failed: [ ]  Stub-limited: [ ]
Slowest/confusing step: [step + time + what happened]
Hints given (exact): [ ]

## In their words (verbatim quotes)
- First impression: ""
- Moment of confusion: ""
- Moment of trust/distrust: ""
- Earnings/payout understanding: ""
- Privacy understanding (what is shown, to whom, when): ""

## Ratings (1 = very hard/unclear, 5 = very easy/clear)
Sign up / OTP: [ ]   Profile: [ ]   Find a job / post a job: [ ]
Apply / review applicants: [ ]   Hire–complete–rate: [ ]
Saved jobs: [ ]   Notifications: [ ]   Messages: [ ]
Report/block findability: [ ]   Overall trust: [ ]

## Open answers
1. What do you think Part-Timers is for? 
2. What would stop you using this for real nearby work?
3. What information did you want that was missing? What was asked that felt unnecessary or unsafe?
4. Did anything make you think a real job, real contact, or real money was involved? What exactly?
5. If you could change one thing before launch, what?

## Bugs/observations filed
- [severity] [title] — [issue link/ID once filed]
- 

## Consent & close-out
[ ] Tester confirms 18+, test-only use understood, no real job/money/contact exchanged.
[ ] Tester agrees quotes above are accurate and may be used anonymously (T-ID only).
[ ] Deletion completed (T03/T10 only) / deletion located only (others).
```

Group debrief sheet (one per session): top 5 findings, critical issues, stub-labelling verdict, checklist totals, bugs filed count by severity, decisions needed from Sujith.

---

## 7. Privacy and safety rules (facilitator-enforced)

1. **TEST-labelled everything.** Every job title starts with `TEST —`. No tester applies to, messages about, or reports a non-TEST job/account. Facilitator pre-checks the job list before each session and removes/closes stray test jobs afterwards.
2. **No real phone/address beyond the app.** Phone numbers are used only for sign-up/OTP inside the app. Nobody writes a phone number or exact address in a job title, description, message, feedback form, or bug report. Areas/localities only; distances stay coarse.
3. **No Aadhaar, ever** — no number, no image, no "last 4 digits." Any screen or person asking for it stops the session task immediately and is logged as critical.
4. **18+ only**, confirmed before sign-up. No testing with or through a minor's account or device.
5. **No real money or identifiers.** No real UPI, bank, or billing identifiers are entered. If a flow requires a value to proceed, the facilitator supplies an obviously fake test value or the task stops at that screen and the blocker is logged. Earnings/payout copy must never imply live payment.
6. **OTP secrecy.** OTPs are never spoken, shared, screenshotted, or written in notes/logs/issues.
7. **Contact stays in-app and post-hire.** No tester contacts another outside the session about the test. Contact-on-click details seen post-hire are not copied into notes or used after the session.
8. **Screenshots and recordings** only with tester consent, private data covered before sharing, stored only where Sujith designates. Default: screenshots for bugs, no video, no audio recording.
9. **Data minimisation in notes.** Feedback forms, bug logs, and issues use T-IDs and personas only. If personal data slips into a note or screenshot, redact it before it leaves the session.
10. **After the session:** facilitator closes all `TEST —` jobs, confirms deletion testers' accounts are gone, and lists any test account/data that still needs cleanup for Sujith. Testers are told plainly that no real hiring, contact, or payment will follow from the test.

---

## 8. Session schedule template (2 sessions)

Two sessions of 6 testers each keep hire/complete/rate pairs in the same room (or same call) at the same time. Suggested split so each session has workers and employers who interact:

- **Session 1:** T01 student, T02 homemaker, T04 experienced worker, T07 shop owner, T09 household employer, T12 observer. (T11 joins for the final safety sweep, or reviews Session 1 artefacts before Session 2.)
- **Session 2:** T03 graduate, T05 delivery seeker, T06 low digital confidence, T08 cafe manager, T10 event organiser, T11 safety/admin. (T12 observes again if available; otherwise T11 doubles as observer and Sujith confirms who owns the checklist.)

Each session: **about 2.5 hours** with breaks. Do not rush T06; if Session 2 runs long, drop optional comparisons, never the safety rows.

| Time | Block | Who | Notes |
|---|---|---|---|
| 0:00–0:15 | Welcome, purpose, stub honesty table, ground rules, 18+ confirmation, consent for screenshots/notes | All | Read Sections 1 and 3 aloud. Confirm TEST-only, no real job/money/contact. |
| 0:15–0:30 | Guest browse + search/filter (spine A, D-preview) | Workers + employers | Observer logs guest-privacy checks (row 2). |
| 0:30–0:50 | Sign-up/OTP + profile (spine B, C) | Workers + employers | Facilitator ready with approved OTP test method if real send is not live. No OTP sharing. |
| 0:50–1:10 | Workers: search/filter/save/apply. Employers: post `TEST —` jobs | Split, same room/call | Employers post first 10 min so workers apply to fresh TEST jobs; workers use saved-jobs spine E meanwhile. |
| 1:10–1:20 | Break | All | Facilitator checks applications/offers are lined up for the hire block. |
| 1:20–1:50 | Review applicants → offer → accept/decline → contact timing → complete → rate; edit/repost/close | Paired workers + employers | Observer watches state consistency on both sides (rows 17–21). |
| 1:50–2:05 | Messages, notifications sweep, earnings honesty check | All | Stub labelling judged here (rows 23–25). No real identifiers. |
| 2:05–2:20 | Report/block (designated test account), deletion findability; T03/T10 deletion execution last | All | T11 verifies block/report/deletion outcomes. |
| 2:20–2:35 | Feedback forms, ratings, verbatim quotes | Each tester | Observer completes checklist totals. |
| 2:35–2:45 | Group debrief: top 5 findings read back, bugs/severities agreed, close-out and cleanup list | All | Confirm no real follow-up contact; thank testers. |

Remote variant: same order over a video call with screen-share only when a tester is stuck or showing a bug; observer keeps the checklist; screenshots go to the facilitator, redacted, during the session — not to a group chat.

---

## 9. Bug severity definitions and how to file a GitHub issue

### Severity

| Severity | Definition | Examples | Response |
|---|---|---|---|
| **S0 — Critical** | Privacy, safety, or trust breach; or data loss. Stop the affected task immediately. | Phone/exact address visible to guests or pre-hire; Aadhaar requested; deleted account still usable; full payout identifier displayed; blocked account can still message/apply | Facilitator stops task, captures redacted evidence, informs Sujith the same day. Blocks any wider testing until fixed and re-tested. |
| **S1 — Major** | Core flow broken with no reasonable workaround. | Cannot sign up/OTP with no explanation; cannot apply or post; offer/accept state mismatch; rating saved to wrong person; saved jobs lost | File before next session; fix or explicit workaround required before exit criteria can pass. |
| **S2 — Minor** | Flow works but is confusing, slow, or inconsistent. | Filter labels unclear; notification wording vague; web/Android copy differs; back navigation surprising but recoverable | File and batch; fix in normal priority order. |
| **S3 — Cosmetic / suggestion** | Visual polish or improvement idea, no task impact. | Alignment, icon clarity, wording preference, feature request | File as enhancement or collect in debrief notes; never blocks exit. |
| **Stub observation** | Feature not live yet (push client/sender, real WhatsApp OTP send, messages/earnings UI wiring if not landed, passkey client, live payouts). Not a bug if honestly labelled. | No push alert; unwired messages screen clearly labelled; earnings shows payouts coming soon | Log on checklist as **S**. Becomes S1/S2 only if UI claims the feature works for real. |

### Filing a GitHub issue (one issue per bug)

File in the Part-Timers repository only after Sujith approves filing from this test round. Until then, keep the bug log in the session notes. Short, plain titles; no personal data; no screenshots with unredacted phone numbers, OTPs, addresses, or identifiers.

```markdown
Title: [S1] Worker cannot withdraw application on Android
Labels: bug, severity:S1, surface:android   (use existing labels only; do not invent a label scheme mid-test)

Tester role: T03 (recent graduate) — Session 2
Surface: Android app / Web (browser + width if web)
Build/version or date tested: [as shown in app / session date]

Steps to reproduce:
1. Sign in as a worker with an active application to a TEST job.
2. Open applications, open the TEST job application.
3. Tap Withdraw.

Expected: Application status becomes Withdrawn for worker and employer.
Actual: [exact error wording or behaviour]

Frequency: Every time / Once / Intermittent ([n] of [m] tries)
Evidence: [redacted screenshot reference]
Checklist row: 13
Notes: [workaround if any; stub-related? yes/no]
```

Rules: one bug per issue; severity in the title; steps a stranger could follow using a `TEST —` job; expected vs actual; exact error text; no tester names, phone numbers, OTPs, addresses, or real identifiers anywhere in the issue. Design confusion with no broken behaviour is filed as a UX finding with the tester's verbatim quote (T-ID only), not dressed up as a crash.

---

## 10. Entry and exit criteria

### Entry — all must be true before Session 1 is scheduled

- [ ] Sujith has approved this kit, the 12-person tester list, and the session split.
- [ ] Every tester is confirmed 18+ and has agreed to test-only use (no real job, contact, or money).
- [ ] OTP path for the session is decided: real WhatsApp OTP send confirmed live, **or** an approved test method is ready and the stub wording in Section 1 will be read aloud. Nobody improvises OTP sharing.
- [ ] Android install path works on a clean device (install, open, sign in, browse) and web loads signed-out at https://part-timers.vercel.app.
- [ ] Facilitator has pre-checked the live job list: no stray non-TEST jobs will confuse testers, and the designated report/block test account/job is ready.
- [ ] Known-stub list (Section 1 table) re-verified against the current build on the day — messages/earnings UI wiring landed or not, push client/sender, passkey client, real WhatsApp OTP send, payouts, language options.
- [ ] Observer has the checklist, feedback forms, and bug log ready; screenshot consent wording agreed.
- [ ] Cleanup owner named for closing TEST jobs and removing leftover test data after each session.

### Exit — the round is done when all are true

- [ ] Both sessions run, or any missed role is explicitly waived by Sujith with the gap recorded.
- [ ] Checklist completed for every tester; totals and pass bar (Section 5) reported honestly, including H/F/S rows.
- [ ] Zero open S0 issues. Every S1 has a filed issue and a fix-or-workaround decision from Sujith.
- [ ] Every stub/pending row (push client, OTP send, messages/earnings UI wiring, passkey client, payouts) has a labelling verdict: honest, or a filed copy bug.
- [ ] All `TEST —` jobs closed, deletion testers verified deleted, leftover test accounts/data listed for cleanup.
- [ ] Feedback forms complete with consent lines checked; debrief top-5 findings agreed with testers.
- [ ] A short summary goes to Sujith: what passed, what failed, top fixes in priority order, and a recommendation — proceed, fix-and-retest the failed rows only, or pause. No wider invite goes out on the basis of this round without his word.

---

## 11. What needs Sujith

Nothing in this kit contacts anyone or publishes anything. Before Session 1, Sujith needs to decide/provide:

1. **Tester list:** the actual 12 people mapped to T01–T12 (or approve recruiting against these personas), confirmation each is 18+, and how they will be invited. No invitations go out until he approves the list and wording.
2. **OTP sender decision:** confirm whether real WhatsApp OTP send is live for testers' numbers; if not, approve the test method the facilitator will use and who operates it. (Template/sender setup, tokens, and any payment step are his side only — never shared in session notes or issues.)
3. **Device install:** the Android build testers will install (link/file and version), confirmation it points at the live service, and a quick clean-device install check. Also confirm which testers use their own phones versus a provided device.
4. **Session logistics:** dates/times for the 2 sessions, in-person or remote, venue/call link, facilitator and observer names (T11/T12 owners), and any thank-you/compensation for testers — stated plainly up front so nobody expects a real job or payment from the test.
5. **Designated safety fixtures:** which test account/job is the report/block target, and confirmation T03/T10 (or replacements) are the deletion testers.
6. **Data handling:** where feedback forms, screenshots, and the bug log live; who can see them; when test data is cleaned up and by whom.
7. **GitHub filing go-ahead:** whether bugs from this round are filed as issues immediately after each session or held for his review first, and confirmation of the repository/labels to use.
8. **Pass bar confirmation:** approve or adjust the Section 5 pass bar and Section 10 exit criteria, so "good enough for the next step" is decided before results arrive, not after.
9. **Open product calls that affect test copy:** launch area used in scenarios, employer verification level testers will see, and who-pays wording if it appears on any screen — so facilitators answer questions consistently and honestly.

---

*No tester has been contacted from this document. Invitations go out only after Sujith approves the tester list and session plan.*
