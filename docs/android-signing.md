# Android signing

One release key for all apps. Never generate a per-app key.

Release certificate SHA-256 (pinned, verify every release APK with apksigner):

`5db8c953b8e770975f22a64f457af542970f7b025898b97037b9eaa354ab2edf`

Package: `com.parttimers.part_timers_mobile`. Each release must bump versionCode (pubspec `+N`) so it installs over the previous release. If an installed build was signed with a different key, Android will refuse install-over; uninstall that old build once, install the pinned-key release, and future releases install over normally.
