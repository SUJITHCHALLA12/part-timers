import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../features/auth/session.dart';

/// Push client (consent-first).
///
/// Nothing is requested on app start or sign-in: the system permission
/// prompt only appears when the user taps "Turn on" in Notifications.
/// After opting in, sign-in silently re-registers the current FCM
/// token (no prompt) and sign-out unregisters it (in session.dart).
///
/// Until the Firebase project is configured for this app
/// (google-services.json on Android, GoogleService-Info.plist + APNs
/// on iOS) initialisation fails and this stays honestly "not set up
/// yet": no token is registered and in-app notifications keep working.
enum PushStatus { unsupported, unconfigured, denied, enabled, off }

class PushException implements Exception {
  PushException(this.message);
  final String message;
  @override
  String toString() => message;
}

const _store = FlutterSecureStorage();
const _tokenKey = 'push_token';
const _optedKey = 'push_opted_in';
const _accessKey = 'v2_access';

class PushClient {
  bool _listening = false;

  String get _platform =>
      defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';

  bool get _supported =>
      !kIsWeb &&
      (defaultTargetPlatform == TargetPlatform.android ||
          defaultTargetPlatform == TargetPlatform.iOS);

  /// Where a tapped push should land, by payload type. Payload data
  /// contract: { type, job_id?, application_id? } (ids only, no
  /// personal details). Unknown types land on Notifications.
  static String routeForData(Map<String, dynamic> data) =>
      switch (data['type']) {
        'message_received' => '/notifications',
        'application_received' ||
        'application_withdrawn' ||
        'offer_accepted' ||
        'offer_declined' =>
          '/applicants',
        'application_shortlisted' ||
        'offer_received' ||
        'application_rejected' =>
          '/applications',
        _ => '/notifications',
      };

  Future<bool> _init() async {
    if (!_supported) return false;
    try {
      if (Firebase.apps.isEmpty) await Firebase.initializeApp();
      return true;
    } catch (_) {
      return false; // Firebase project not configured for this build
    }
  }

  Future<bool> get _optedIn async =>
      await _store.read(key: _optedKey) == '1';

  Future<PushStatus> status() async {
    if (!_supported) return PushStatus.unsupported;
    if (!await _init()) return PushStatus.unconfigured;
    final settings =
        await FirebaseMessaging.instance.getNotificationSettings();
    if (settings.authorizationStatus == AuthorizationStatus.denied) {
      return PushStatus.denied;
    }
    final token = await _store.read(key: _tokenKey);
    if (await _optedIn && token != null) return PushStatus.enabled;
    return PushStatus.off;
  }

  Future<void> _register(Session session, String token) async {
    await session.postAuthed('/api/v1/me/device-tokens',
        data: {'token': token, 'platform': _platform});
    await _store.write(key: _tokenKey, value: token);
  }

  void _listenTokenRefresh(Session session) {
    if (_listening) return;
    _listening = true;
    FirebaseMessaging.instance.onTokenRefresh.listen((token) async {
      // Only for a signed-in, opted-in user; sign-out clears the
      // access token, which stops a late refresh re-registering.
      if (!await _optedIn) return;
      if (await _store.read(key: _accessKey) == null) return;
      try {
        await _register(session, token);
      } catch (_) {
        // Offline: next sign-in sync re-registers.
      }
    });
  }

  /// User tapped "Turn on": the only place permission is asked.
  Future<void> enable(Session session) async {
    if (!_supported) {
      throw PushException(
          'Push notifications are not supported on this device.');
    }
    if (!await _init()) {
      throw PushException(
          'Push notifications are not set up yet. In-app '
          'notifications still work.');
    }
    final settings = await FirebaseMessaging.instance.requestPermission();
    if (settings.authorizationStatus == AuthorizationStatus.denied) {
      throw PushException(
          'Notifications are blocked for this app. Allow them in '
          'your phone settings, then try again.');
    }
    final token = await FirebaseMessaging.instance.getToken();
    if (token == null || token.isEmpty) {
      throw PushException(
          'Push notifications are not set up yet. In-app '
          'notifications still work.');
    }
    try {
      await _register(session, token);
    } catch (e) {
      throw PushException(errorText(e));
    }
    await _store.write(key: _optedKey, value: '1');
    _listenTokenRefresh(session);
  }

  /// User tapped "Turn off": unregister server-side, drop the token.
  Future<void> disable(Session session) async {
    await _store.delete(key: _optedKey);
    final token = await _store.read(key: _tokenKey);
    await _store.delete(key: _tokenKey);
    if (token != null) {
      try {
        await session.postAuthed('/api/v1/me/device-tokens/unregister',
            data: {'token': token});
      } catch (_) {
        // Offline: the token row is reassigned on next registration
        // or dropped when the sender finds it invalid.
      }
    }
    if (await _init()) {
      try {
        await FirebaseMessaging.instance.deleteToken();
      } catch (_) {}
    }
  }

  /// After sign-in: re-register quietly if already opted in and
  /// permission is still granted. Never prompts, never throws.
  Future<void> sync(Session session) async {
    try {
      if (!await _optedIn || !await _init()) return;
      final settings =
          await FirebaseMessaging.instance.getNotificationSettings();
      if (settings.authorizationStatus == AuthorizationStatus.denied) return;
      final token = await FirebaseMessaging.instance.getToken();
      if (token == null || token.isEmpty) return;
      await _register(session, token);
      _listenTokenRefresh(session);
    } catch (_) {
      // Offline or not configured: retry next sign-in.
    }
  }

  /// Route taps on delivered pushes (background + terminated start).
  /// Foreground pushes need no banner: the in-app list is the source
  /// of truth and refreshes when opened.
  Future<void> handleOpened(void Function(String route) go) async {
    if (!await _init()) return;
    FirebaseMessaging.onMessageOpenedApp.listen((message) {
      go(routeForData(message.data));
    });
    final initial = await FirebaseMessaging.instance.getInitialMessage();
    if (initial != null) go(routeForData(initial.data));
  }
}

final pushClientProvider = Provider<PushClient>((ref) => PushClient());

/// Consent card shown at the top of Notifications.
class PushOptInCard extends ConsumerStatefulWidget {
  const PushOptInCard({super.key});
  @override
  ConsumerState<PushOptInCard> createState() => _PushOptInCardState();
}

class _PushOptInCardState extends ConsumerState<PushOptInCard> {
  PushStatus? _status;
  bool _busy = false;
  String? _message;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final status = await ref.read(pushClientProvider).status();
    if (mounted) setState(() => _status = status);
  }

  Future<void> _toggle(bool on) async {
    setState(() {
      _busy = true;
      _message = null;
    });
    final client = ref.read(pushClientProvider);
    final session = ref.read(sessionProvider.notifier);
    try {
      if (on) {
        await client.enable(session);
        _message = 'Push notifications are on for this phone.';
      } else {
        await client.disable(session);
        _message = 'Push notifications are off for this phone.';
      }
    } on PushException catch (e) {
      _message = e.message;
    } catch (e) {
      _message = errorText(e);
    }
    await _load();
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final status = _status;
    final text = switch (status) {
      null => 'Checking push notification setup…',
      PushStatus.unsupported =>
        'Push notifications are not supported on this device. '
            'In-app notifications still work.',
      PushStatus.unconfigured =>
        'Push notifications are not set up yet. In-app '
            'notifications still work.',
      PushStatus.denied =>
        'Notifications are blocked for this app. Allow them in '
            'your phone settings to turn push on.',
      PushStatus.enabled =>
        'Push notifications are on for this phone. You can turn '
            'them off any time.',
      PushStatus.off =>
        'Get application and offer updates on this phone, even '
            'when the app is closed. Nothing is sent without your '
            'permission.',
    };
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Push notifications',
                style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            Text(text),
            if (_message != null) ...[
              const SizedBox(height: 8),
              Text(_message!),
            ],
            if (status == PushStatus.off ||
                status == PushStatus.enabled) ...[
              const SizedBox(height: 12),
              FilledButton(
                onPressed:
                    _busy ? null : () => _toggle(status == PushStatus.off),
                child: Text(_busy
                    ? 'Saving…'
                    : status == PushStatus.off
                        ? 'Turn on push notifications'
                        : 'Turn off push notifications'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Wire the after-sign-in sync (see session.dart). Set once from
/// main; harmless if Firebase is not configured yet.
void registerPushSyncHook() {
  pushSyncHook = (session) => PushClient().sync(session);
}
