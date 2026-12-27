import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../jobs/data.dart';

typedef User = ({String? name, String? role});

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
  User _user(Object? u) =>
      (name: (u as Map)['display_name'] as String?, role: u['role'] as String?);

  @override
  Future<User?> build() async {
    final token = await _store.read(key: _access);
    if (token == null) return null;
    try {
      final res = await _dio.get('/api/v1/auth/me',
          options: Options(headers: {'Authorization': 'Bearer $token'}));
      return _user(res.data['user']);
    } on DioException catch (e) {
      if (e.response?.statusCode == 401) return _rotate();
      return (name: null, role: null); // offline: keep the session
    }
  }

  Future<User?> _rotate() async {
    final token = await _store.read(key: _refresh);
    if (token == null) return null;
    try {
      final res = await _dio
          .post('/api/v1/auth/refresh', data: {'refresh_token': token});
      return _save(res.data as Map);
    } on DioException catch (e) {
      if (e.response?.statusCode != 401) return (name: null, role: null);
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
  }

  /// Returns the seconds to wait before resending.
  Future<int> requestOtp(String phone) async {
    final res =
        await _dio.post('/api/v1/auth/otp/request', data: {'phone': phone});
    return (res.data['resend_after_seconds'] as num).toInt();
  }

  Future<void> verify(String phone, String code) async {
    final res = await _dio
        .post('/api/v1/auth/otp/verify', data: {'phone': phone, 'code': code});
    state = AsyncData(await _save(res.data as Map));
  }

  Future<Options> authenticatedOptions() async {
    final token = await _store.read(key: _access);
    if (token == null) throw StateError('Sign in to continue.');
    return Options(headers: {'Authorization': 'Bearer $token'});
  }

  void updateDisplayName(String name) {
    final current = state.valueOrNull;
    if (current != null) state = AsyncData((name: name, role: current.role));
  }

  Future<void> signOut() async {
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

