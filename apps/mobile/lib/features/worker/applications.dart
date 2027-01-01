import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../auth/session.dart';

class WorkerApplication {
  const WorkerApplication({
    required this.id,
    required this.jobId,
    required this.title,
    required this.category,
    required this.payAmountPaise,
    required this.payPeriod,
    required this.area,
    required this.status,
    required this.createdAt,
    this.startsAt,
  });

  factory WorkerApplication.fromJson(Map<String, dynamic> json) => WorkerApplication(
        id: json['id'] as String,
        jobId: json['job_id'] as String,
        title: json['title'] as String,
        category: json['category'] as String,
        payAmountPaise: (json['pay_amount_paise'] as num).toInt(),
        payPeriod: json['pay_period'] as String,
        area: json['area'] as String,
        status: json['status'] as String,
        createdAt: DateTime.parse(json['created_at'] as String).toLocal(),
        startsAt: json['starts_at'] == null
            ? null
            : DateTime.parse(json['starts_at'] as String).toLocal(),
      );

  final String id, jobId, title, category, payPeriod, area, status;
  final int payAmountPaise;
  final DateTime createdAt;
  final DateTime? startsAt;

  String get statusLabel => switch (status) {
        'applied' => 'Applied',
        'shortlisted' => 'Shortlisted',
        'offered' => 'Offer received',
        'hired' => 'Hired',
        'completed' => 'Completed',
        'no_show' => 'No-show',
        'rejected' => 'Rejected',
        'withdrawn' => 'Withdrawn',
        'declined' => 'Offer declined',
        _ => status,
      };

  bool get canWithdraw => status == 'applied' || status == 'shortlisted';
  bool get canRespondToOffer => status == 'offered';
  bool get canRevealContact => status == 'hired';
  bool get canMessage => status == 'hired' || status == 'completed';
  bool get canComplete => status == 'hired';
  bool get canRate => status == 'completed';

  String get pay {
    final rupees = payAmountPaise / 100;
    final amount = payAmountPaise % 100 == 0 ? rupees.toStringAsFixed(0) : rupees.toStringAsFixed(2);
    return '₹$amount / $payPeriod';
  }
}

final applicationsProvider = FutureProvider.autoDispose<List<WorkerApplication>>((ref) async {
  final signedIn = await ref.watch(sessionProvider.future);
  if (signedIn == null) return const [];
  final response = await ref
      .read(sessionProvider.notifier)
      .getAuthed<Map<String, dynamic>>('/api/v1/applications/me');
  final rows = response.data?['data'] as List? ?? const [];
  return [
    for (final row in rows)
      WorkerApplication.fromJson(row as Map<String, dynamic>),
  ];
});

Future<void> applyToJob(WidgetRef ref, String jobId) async {
  await ref
      .read(sessionProvider.notifier)
      .postAuthed('/api/v1/jobs/$jobId/applications');
  ref.invalidate(applicationsProvider);
}

Future<void> withdrawApplication(WidgetRef ref, String applicationId) async {
  await ref
      .read(sessionProvider.notifier)
      .postAuthed('/api/v1/applications/$applicationId/withdraw');
  ref.invalidate(applicationsProvider);
}

/// Accepting an offer is what shares contact details with both sides;
/// declining ends the application (the worker may apply again later).
Future<void> respondToOffer(
    WidgetRef ref, String applicationId, bool accept) async {
  await ref.read(sessionProvider.notifier).postAuthed(
      '/api/v1/applications/$applicationId/offer/${accept ? 'accept' : 'decline'}');
  ref.invalidate(applicationsProvider);
}
