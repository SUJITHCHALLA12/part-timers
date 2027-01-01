import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../jobs/data.dart';

typedef User = ({String? id, String? name, String? role});

/// Set by push_client.dart; called after sign-in so an opted-in
/// phone re-registers its push token without a permission prompt.
Future<void> Function(Session session)? pushSyncHook;

const _store = FlutterSecureStorage();
const _access = 'v2_access', _refresh = 'v2_refresh';

String errorText(Object e) {
  final data = e is DioException ? e.response?.data : null;
  if (data is Map && data['error'] is Map) return '${data['error']['message']}';
  return 'No connection or the server is unavailable. Try again.';
}

final sessionProvider = AsyncNotifierProvider<Session, User?>(Session.new);

/// null means signed out.
class Session extends AsyncNotifier<User?> {
  Dio get _dio => ref.read(dioProvider);
  User _user(Object? u) => (id: (u as Map)['id'] as String?, name: u['display_name'] as String?, role: u['role'] as String?);

  @override
  Future<User?> build() async {
    final token = await _store.read(key: _access);
    if (token == null) return null;
    try {
      final res = await _dio.get('/api/v1/auth/me', options: Options(headers: {'Authorization': 'Bearer $token'}));
      return _user(res.data['user']);
    } on DioException catch (e) {
      if (e.response?.statusCode == 401) return _rotate();
      return (id: null, name: null, role: null); // offline: keep the session
    }
  }

  Future<User?> _rotate() async {
    final token = await _store.read(key: _refresh);
    if (token == null) return null;
    try {
      final res = await _dio.post('/api/v1/auth/refresh', data: {'refresh_token': token});
      return await _save(res.data as Map);
    } on DioException catch (e) {
      if (e.response?.statusCode != 401) return (id: null, name: null, role: null);
      await _clear();
      return null;
    }
  }

  Future<User> _save(Map body) async {
    await _store.write(key: _access, value: body['access_token'] as String);
    await _store.write(key: _refresh, value: body['refresh_token'] as String);
    return _user(body['user']);
  }

  Future<void> _clear() async {
    await _store.delete(key: _access);
    await _store.delete(key: _refresh);
    await _store.delete(key: 'push_token');
  }

  /// Unregister this phone's push token while still authenticated,
  /// so the next account on this phone never gets its pushes.
  Future<void> _unregisterPush() async {
    final token = await _store.read(key: 'push_token');
    if (token == null) return;
    try {
      await postAuthed('/api/v1/me/device-tokens/unregister',
          data: {'token': token});
    } catch (_) {
      // Offline: the row is reassigned on next registration or
      // dropped when the sender finds it invalid.
    }
  }

  /// Returns the seconds to wait before resending.
  Future<int> requestOtp(String phone) async {
    final res = await _dio.post('/api/v1/auth/otp/request', data: {'phone': phone});
    return (res.data['resend_after_seconds'] as num).toInt();
  }

  /// Returns an mfa_token when authenticator two-step is on (the caller
  /// collects a code for [verifyTotp]); null once fully signed in.
  /// OTP never bypasses TOTP.
  Future<String?> verify(String phone, String code) async {
    final res = await _dio.post('/api/v1/auth/otp/verify', data: {'phone': phone, 'code': code});
    return _finishLogin(res.data as Map);
  }

  Future<String?> _finishLogin(Map body) async {
    if (body['mfa_required'] == true) return body['mfa_token'] as String;
    state = AsyncData(await _save(body));
    // Re-register push quietly if this phone already opted in.
    await pushSyncHook?.call(this);
    return null;
  }

  /// Exchanges the 5-minute mfa_token + authenticator/recovery code
  /// for a full session.
  Future<void> verifyTotp(String mfaToken, String code) async {
    final res = await _dio.post('/api/v1/auth/totp/verify',
        data: {'mfa_token': mfaToken, 'code': code});
    state = AsyncData(await _save(res.data as Map));
    await pushSyncHook?.call(this);
  }

  // Passkeys (backend #34). The device ceremony lives in
  // features/account/security.dart; these are the API calls around it.
  Future<Map> passkeyLoginOptions() async =>
      (await _dio.post('/api/v1/auth/passkeys/login/options', data: {})).data as Map;

  Future<String?> passkeyLoginVerify(String challengeId, Map response) async {
    final res = await _dio.post('/api/v1/auth/passkeys/login/verify',
        data: {'challenge_id': challengeId, 'response': response});
    return _finishLogin(res.data as Map);
  }

  Future<List> fetchPasskeys() async =>
      ((await getAuthed('/api/v1/auth/passkeys')).data as Map)['passkeys'] as List? ?? [];

  Future<Map> passkeyRegisterOptions() async =>
      (await postAuthed('/api/v1/auth/passkeys/register/options', data: {})).data as Map;

  Future<void> passkeyRegisterVerify(
      String challengeId, Map response, String? name) async {
    await postAuthed('/api/v1/auth/passkeys/register/verify', data: {
      'challenge_id': challengeId,
      'response': response,
      if (name != null && name.isNotEmpty) 'name': name,
    });
  }

  Future<void> deletePasskey(String id) =>
      deleteAuthed('/api/v1/auth/passkeys/$id');

  // Authenticator two-step (TOTP).
  Future<Map> totpStatus() async =>
      (await getAuthed('/api/v1/auth/totp/status')).data as Map;

  Future<Map> totpSetup() async =>
      (await postAuthed('/api/v1/auth/totp/setup', data: {})).data as Map;

  Future<List> totpConfirm(String code) async =>
      ((await postAuthed('/api/v1/auth/totp/confirm', data: {'code': code}))
              .data as Map)['recovery_codes'] as List? ??
          [];

  Future<void> totpDisable(String code) =>
      deleteAuthed('/api/v1/auth/totp', data: {'code': code});

  Future<Options> authenticatedOptions() async {
    final token = await _store.read(key: _access);
    if (token == null) throw StateError('Sign in to continue.');
    return Options(headers: {'Authorization': 'Bearer $token'});
  }

  Future<bool>? _refreshing;

  /// Rotates the session once; concurrent 401s share the same refresh.
  /// Returns false (and clears the session) when refresh is rejected.
  Future<bool> _refreshOnce() {
    return _refreshing ??= () async {
      try {
        final user = await _rotate();
        if (user == null) {
          state = const AsyncData(null);
          return false;
        }
        state = AsyncData(user);
        return true;
      } finally {
        _refreshing = null;
      }
    }();
  }

  /// Runs an authenticated request; on 401 refreshes the 15-minute access
  /// token once and retries once. Refresh failure clears the session so
  /// the UI routes back to sign-in.
  Future<Response<T>> requestAuthed<T>(
      Future<Response<T>> Function(Options options) run) async {
    try {
      return await run(await authenticatedOptions());
    } on DioException catch (e) {
      if (e.response?.statusCode != 401) rethrow;
      if (!await _refreshOnce()) rethrow;
      return run(await authenticatedOptions());
    }
  }

  /// Login-as intent: one account, never downgrade the other side.
  Future<void> ensureMode(String mode) async {
    final role = state.valueOrNull?.role;
    final needsBoth = (mode == 'client' && role == 'worker') ||
        (mode == 'worker' &&
            (role == 'employer' || role == 'client'));
    if (!needsBoth) return;
    await patchAuthed('/api/v1/profile/me', data: {'role': 'both'});
    await refreshSession();
  }

  Future<Map> fetchOnboarding() async =>
      ((await getAuthed('/api/v1/auth/onboarding')).data as Map)['data'] as Map;

  Future<Map> saveOnboardingProfile(Map<String, Object?> body) async =>
      ((await putAuthed('/api/v1/auth/onboarding/profile', data: body)).data
          as Map)['data'] as Map;

  Future<void> requestEmailOtp(String email) =>
      postAuthed('/api/v1/auth/onboarding/email/request',
          data: {'email': email});

  Future<Map> verifyEmailOtp(String email, String code) async =>
      ((await postAuthed('/api/v1/auth/onboarding/email/verify',
              data: {'email': email, 'code': code}))
          .data as Map)['data'] as Map;

  Future<void> completeTour() =>
      postAuthed('/api/v1/auth/onboarding/tour/complete', data: {});

  /// Force a token rotation, e.g. after a role change so the new access
  /// token carries the updated role claim.
  Future<bool> refreshSession() => _refreshOnce();

  Future<Response<T>> getAuthed<T>(String path) =>
      requestAuthed((options) => _dio.get<T>(path, options: options));

  Future<Response<T>> postAuthed<T>(String path, {Object? data}) =>
      requestAuthed((options) => _dio.post<T>(path, data: data, options: options));

  Future<Response<T>> patchAuthed<T>(String path, {Object? data}) =>
      requestAuthed((options) => _dio.patch<T>(path, data: data, options: options));

  Future<Response<T>> putAuthed<T>(String path, {Object? data}) =>
      requestAuthed((options) => _dio.put<T>(path, data: data, options: options));

  Future<Response<T>> deleteAuthed<T>(String path, {Object? data}) =>
      requestAuthed(
          (options) => _dio.delete<T>(path, data: data, options: options));

  /// Upload raw image bytes (profile photo); content type from the file.
  Future<Response<Map<String, dynamic>>> putBytesAuthed(
          String path, Uint8List bytes, String contentType) =>
      requestAuthed((options) => _dio.put<Map<String, dynamic>>(path,
          data: Stream.fromIterable([bytes]),
          options: options.copyWith(
            contentType: contentType,
            headers: {...?options.headers, Headers.contentLengthHeader: bytes.length},
          )));

  /// Photo bytes (worker photos need auth). Null when none/unavailable.
  Future<Uint8List?> photoBytes(String photoUrl) async {
    try {
      final res = await requestAuthed((options) => _dio.get<List<int>>(
          photoUrl,
          options: options.copyWith(responseType: ResponseType.bytes)));
      return res.data == null ? null : Uint8List.fromList(res.data!);
    } on DioException {
      return null;
    }
  }

  void updateDisplayName(String name) {
    final current = state.valueOrNull;
    if (current != null) {
      state = AsyncData((id: current.id, name: name, role: current.role));
    }
  }

  /// Permanently deletes the account (DELETE /api/v1/auth/me). The
  /// server requires the literal confirmation; local tokens are
  /// cleared only after it accepts, so a refusal keeps the session.
  Future<void> deleteAccount() async {
    await _unregisterPush();
    await deleteAuthed('/api/v1/auth/me', data: {'confirm': 'DELETE'});
    await _clear();
    state = const AsyncData(null);
  }

  Future<void> signOut() async {
    await _unregisterPush();
    final token = await _store.read(key: _refresh);
    await _clear();
    state = const AsyncData(null);
    try {
      await _dio.post('/api/v1/auth/logout', data: {'refresh_token': token});
    } on DioException {
      // Local sign-out already done.
    }
  }
}
