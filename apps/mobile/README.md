# Part-Timers Mobile (Flutter)

Flutter starter app for Part-Timers, connecting part-time workers with individuals and businesses across India. The screens are currently UI stubs; they do not call the API.

## Structure

- `lib/main.dart` - app entry point
- `lib/app/router.dart` - go_router routes
- `lib/core/api_client.dart` - HTTP client foundation for the existing backend API (JWT bearer auth)
- `lib/features/auth/` - login, register and OTP stub screens
- `lib/features/worker/` - job list, job detail and my applications stub screens
- `lib/features/employer/` - post job, my jobs and applicants stub screens
- `lib/features/profile/` - profile stub screen
- `test/app_boots_test.dart` - smoke test that the app boots

## Run

```sh
flutter pub get
flutter run --dart-define=API_BASE_URL=https://your-backend.example.com
flutter test
```

The existing API is the legacy SQLite service, not the planned v2 API. Its auth endpoints are `/api/otp/send` and `/api/otp/verify`; the current mobile screens do not yet implement that flow. Never commit secrets; pass the API base URL via `--dart-define`. The default URL is configured for an Android emulator; use your machine's LAN address for a physical device.
