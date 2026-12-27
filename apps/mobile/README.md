# Part-Timers Mobile (Flutter)

Flutter app for Part-Timers, wired to the legacy API (PR #16/#18).

## Structure

- `lib/main.dart` - entry point, 5-tab shell (Home/Jobs/Applications/Messages/Profile)
- `lib/screens/` - home, jobs, job detail, applications, messages, profile, post-a-job, login
- `lib/services/api_client.dart` - only file touching HTTP/token; secure token storage
- `lib/data/`, `lib/widgets/`, `lib/theme.dart` - models, shared widgets, theme
- `test/app_boots_test.dart` - smoke test that the app boots to the tab shell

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
