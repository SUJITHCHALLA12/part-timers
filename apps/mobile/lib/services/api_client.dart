import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

class ApiException implements Exception {
  ApiException(this.message);
  final String message;
  @override
  String toString() => message;
}

/// The only file that touches HTTP or the stored token.
class ApiClient {
  static const _base = String.fromEnvironment('API_BASE_URL', defaultValue: 'https://part-timers.vercel.app');
  static const _store = FlutterSecureStorage();

  Future<String?> get token => _store.read(key: 'wc_token');
  Future<void> saveToken(String value) => _store.write(key: 'wc_token', value: value);
  Future<void> logout() => _store.delete(key: 'wc_token');

  Future<dynamic> send(String method, String path, [Map<String, dynamic>? body]) async {
    final auth = await token;
    final request = http.Request(method, Uri.parse('$_base$path'))
      ..headers['Content-Type'] = 'application/json';
    if (auth != null) request.headers['Authorization'] = 'Bearer $auth';
    if (body != null) request.body = jsonEncode(body);
    final response = await http.Response.fromStream(await request.send()).timeout(const Duration(seconds: 20));
    dynamic data;
    try {
      data = jsonDecode(response.body);
    } on FormatException {
      throw ApiException('The server sent an unexpected response.');
    }
    if (response.statusCode >= 200 && response.statusCode < 300) return data;
    if (response.statusCode == 401 && auth != null) await logout();
    throw ApiException(data is Map ? '${data['error'] ?? 'Request failed'}' : 'Request failed');
  }
}

final api = ApiClient();
