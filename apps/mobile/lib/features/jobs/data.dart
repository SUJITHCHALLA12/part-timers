import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

const _base = String.fromEnvironment('API_V2_URL');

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
        startsAt = DateTime.tryParse('${j['starts_at']}')?.toLocal();
  final String id, title, category, description, area, period;
  final num? paise, distanceM;
  final DateTime? startsAt;

  String get pay => paise == null ? '' : '₹${(paise! / 100).toStringAsFixed(paise! % 100 == 0 ? 0 : 2)} / $period';
  String get place => [area, if (distanceM != null) '~${(distanceM! / 1000).toStringAsFixed(1)} km'].join(', ');
}

typedef JobQuery = ({String q, String? category});

final dioProvider = Provider((_) => Dio(BaseOptions(
    baseUrl: _base,
    connectTimeout: const Duration(seconds: 15),
    receiveTimeout: const Duration(seconds: 20))));

final jobsProvider = FutureProvider.autoDispose.family<List<GuestJob>, JobQuery>((ref, query) async {
  final res = await ref.watch(dioProvider).get<Map<String, dynamic>>('/api/v1/jobs', queryParameters: {
    'limit': 50,
    if (query.q.isNotEmpty) 'q': query.q,
    if (query.category != null) 'category': query.category,
  });
  return [for (final j in res.data!['data'] as List) GuestJob.fromJson(j as Map<String, dynamic>)];
});
