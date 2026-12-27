# Part-Timers Mobile (Flutter)

Flutter app for Part-Timers, connecting part-time workers with individuals and businesses across India. The v2 app supports guest job browsing, OTP sign-in, profile name/area, and worker application actions. Legacy screens and employer workflows still need migration; earnings, messages, and notifications remain labelled placeholders. See `docs/implementation/phase-4-flutter-worker.md`.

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

Set the v2 API base with `--dart-define=API_V2_URL=http://<host>:3000` for local development and staging.

## Placeholders (no API yet)

Earnings, offers, and messaging are placeholder UI. Nearby jobs are not yet filtered using device location. Saved jobs and employer screens are not fully connected to v2. Never commit secrets; pass the API base URL via `--dart-define`. 


App icon: final Part-Timers logo in `assets/icon/` (adaptive foreground padded for circle/squircle/rounded/teardrop, background #037E41), applied by the Android workflow.
