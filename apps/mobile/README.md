# Part-Timers Mobile (Flutter)

Flutter app for Part-Timers, connecting part-time workers with
individuals and businesses across India. Screens merged in PR #16 are
partial: login/OTP, jobs feed, job detail, post-a-job and account
screens exist and talk to the legacy API; earnings, messages and
notifications are labelled placeholders, and sample data is available
behind `USE_MOCK` for development. This is not a finished app —
Phase 4 rewires it to the v2 API (see
`docs/implementation/phase-4-flutter-worker.md`).

## Structure

- `lib/main.dart` - app entry point
- `lib/screens/` - shell, home, jobs, job detail, login, post-job,
  account screens
- `lib/data/` - job model, repository, mock/sample data
- `lib/services/api_client.dart` - HTTP client for the legacy API
- `lib/widgets/` - job card and shared state widgets
- `lib/theme.dart` - app theme
- `test/app_boots_test.dart` - smoke test that the app boots

## Run

```sh
flutter pub get
flutter run
flutter analyze --no-fatal-infos
flutter test
```

Default API base is `https://part-timers.vercel.app`; override with
`--dart-define=API_BASE_URL=http://<host>:3000` for local dev.
Mock data only with `--dart-define=USE_MOCK=true`.

## Placeholders (no API yet)

Earnings, offers and messaging are placeholder UI. Nearby jobs are not
location-filtered yet. Never commit secrets.
The API today is the legacy SQLite service, not the v2 API. Its auth
endpoints are `/api/otp/send` and `/api/otp/verify`. Never commit
secrets; pass the API base URL via `--dart-define`. 


App icon: final Part-Timers logo in `assets/icon/` (adaptive foreground padded for circle/squircle/rounded/teardrop, background #037E41), applied by the Android workflow.
