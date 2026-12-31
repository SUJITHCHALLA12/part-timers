import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// V2 API base URL, supplied at build/run time:
///   flutter run --dart-define=API_V2_URL=https://<api-host>
///   flutter build apk --release --dart-define=API_V2_URL=https://<api-host>
/// CI passes it from the API_V2_URL repository variable. There is no
/// hard-coded production default yet: the API domain is not confirmed, and
/// an emulator-only default (10.0.2.2) would silently break phone builds.
/// When unset, requests fail visibly instead of hitting the wrong host.
const apiV2Url = String.fromEnvironment('API_V2_URL');
const apiV2Configured = apiV2Url != '';

class GuestJob {
  GuestJob.fromJson(Map<String, dynamic> j)
      : id = '${j['id']}',
        title = '${j['title'] ?? ''}',
        category = '${j['category'] ?? ''}',
        description = '${j['description'] ?? ''}',
        area = '${j['area'] ?? ''}',
        paise = num.tryParse('${j['pay_amount_paise']}'),
        period = '${j['pay_period'] ?? ''}',
        distanceM = num.tryParse('${j['distance_m']}'),
        status = '${j['status'] ?? 'open'}',
        startsAt = DateTime.tryParse('${j['starts_at']}')?.toLocal();
  final String id, title, category, description, area, period, status;
  final num? paise, distanceM;
  final DateTime? startsAt;

  String get pay => paise == null ? '' : '₹${(paise! / 100).toStringAsFixed(paise! % 100 == 0 ? 0 : 2)} / $period';
  String get place => [area, if (distanceM != null) '~${(distanceM! / 1000).toStringAsFixed(1)} km'].join(', ');
  String get statusLabel => switch (status) {
        'open' => 'Open',
        'filled' => 'Filled',
        'closed' => 'Closed',
        _ => status,
      };
}

typedef JobQuery = ({String q, String? category, double? lat, double? lng});

final dioProvider = Provider((_) => Dio(BaseOptions(
    baseUrl: apiV2Url,
    connectTimeout: const Duration(seconds: 15),
    receiveTimeout: const Duration(seconds: 20))));

final jobsProvider = FutureProvider.autoDispose.family<List<GuestJob>, JobQuery>((ref, query) async {
  if (!apiV2Configured) {
    throw StateError('API_V2_URL is not set for this build. Set the API_V2_URL repository variable (CI) or pass --dart-define=API_V2_URL=<api-host>.');
  }
  final res = await ref.watch(dioProvider).get<Map<String, dynamic>>('/api/v1/jobs', queryParameters: {
    'limit': 50,
    if (query.q.isNotEmpty) 'q': query.q,
    if (query.category != null) 'category': query.category,
    if (query.lat != null) 'lat': query.lat,
    if (query.lng != null) 'lng': query.lng,
  });
  return [for (final j in res.data!['data'] as List) GuestJob.fromJson(j as Map<String, dynamic>)];
});
