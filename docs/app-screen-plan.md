# Part-Timers app: screen plan
Every screen needs loading, empty, error and offline/slow states. "Stub" means UI over a labelled mock repository.

| # | Screen | Purpose | Data | Status |
|---|---|---|---|---|
|1|Splash/onboarding|Explain, pick language|Local|Built (English only, no language picker)|
|2|Guest home|Search, category, date, distance|Real: GET /api/v1/jobs|Built (no distance filter yet — needs geolocator, Phase 4)|
|3|Job detail|Area only, no contact|Real: passed from list|Built; apply asks for sign-in, then stub-records application (Phase 3 API)|
|4|Login|OTP, cooldown, resume intent|Real: /auth/otp/request, /verify, /refresh|Built|
|5|Profile setup|Name, role, area, availability|Stub (auth/me read is real)|Built on stub|
|6|Worker dashboard|Nearby, status summary|Jobs real, rest stub|Built|
|7|My applications|Status, withdraw|Stub|Built on stub|
|8|Saved jobs|Local saved ids, jobs real|Built|
|9|Employer dashboard|Posts, applicant counts|Stub|Built on stub|
|10|Post a job|Form and worker preview|Stub|Built on stub|
|11|My posts|Edit, close, repost, filled|Stub|Built on stub|
|12|Applicants|Sort, shortlist, hire, reject|Stub|Built on stub|
|13|Messages|Labelled stub|None|Built (labelled stub)|
|14|Notifications|Labelled stub|None|Built (labelled stub)|
|15|Settings|Profile, role, sign out|Mixed|Built|
|16|Earnings|Honest empty state|None|Built (labelled stub)|


Stub contract: see `apps/mobile/lib/features/stub/stub_data.dart`.
Run: `flutter run --dart-define=API_V2_URL=http://10.0.2.2:PORT` (emulator)
or your computer's LAN IP on a real phone; v2 API must be running locally
with PostGIS. Plain http on Android may need a debug-only cleartext setting.
