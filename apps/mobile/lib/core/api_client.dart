import 'dart:convert';

import 'package:http/http.dart' as http;

/// Minimal HTTP client for the existing Part-Timers backend.
///
/// The base URL is supplied at build/run time, never hard-coded with secrets:
/// `flutter run --dart-define=API_BASE_URL=https://your-backend.example.com`
class ApiClient {
  ApiClient({http.Client? httpClient, String? baseUrl, this.token})
      : _http = httpClient ?? http.Client(),
        baseUrl = baseUrl ??
            const String.fromEnvironment(
              'API_BASE_URL',
              defaultValue: 'http://10.0.2.2:3000',
            );

  final http.Client _http;
  final String baseUrl;

  /// JWT bearer token from the existing auth flow, set after login.
  String? token;

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      };

  Uri _uri(String path) => Uri.parse('$baseUrl$path');

  Future<dynamic> getJson(String path) async {
    final response = await _http.get(_uri(path), headers: _headers);
    return _decode(response);
  }

  Future<dynamic> postJson(String path, Map<String, dynamic> body) async {
    final response = await _http.post(_uri(path), headers: _headers, body: jsonEncode(body));
    return _decode(response);
  }

  dynamic _decode(http.Response response) {
    final decoded = response.body.isEmpty ? null : jsonDecode(response.body);
    if (response.statusCode >= 200 && response.statusCode < 300) return decoded;
    throw ApiException(response.statusCode, decoded?.toString() ?? response.reasonPhrase ?? 'Request failed');
  }
}

class ApiException implements Exception {
  ApiException(this.statusCode, this.message);
  final int statusCode;
  final String message;
  @override
  String toString() => 'ApiException($statusCode): $message';
}
