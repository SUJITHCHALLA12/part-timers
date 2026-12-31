import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../auth/session.dart';

/// One in-app notification from GET /api/v1/notifications. The server
/// writes title/body; no phone numbers or exact addresses are included.
class AppNotification {
  const AppNotification({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    required this.createdAt,
    this.jobId,
    this.applicationId,
    this.readAt,
  });

  factory AppNotification.fromJson(Map<String, dynamic> json) =>
      AppNotification(
        id: json['id'] as String,
        type: json['type'] as String? ?? '',
        title: json['title'] as String? ?? '',
        body: json['body'] as String? ?? '',
        jobId: json['job_id'] as String?,
        applicationId: json['application_id'] as String?,
        readAt: json['read_at'] == null
            ? null
            : DateTime.parse(json['read_at'] as String).toLocal(),
        createdAt: DateTime.parse(json['created_at'] as String).toLocal(),
      );

  final String id, type, title, body;
  final String? jobId, applicationId;
  final DateTime? readAt;
  final DateTime createdAt;

  bool get unread => readAt == null;

  /// Where tapping this notification should land, by who it concerns.
  String? get route => switch (type) {
        'application_received' ||
        'application_withdrawn' ||
        'offer_accepted' ||
        'offer_declined' =>
          '/applicants',
        'application_shortlisted' ||
        'offer_received' ||
        'application_rejected' =>
          '/applications',
        _ => null,
      };

  AppNotification markRead(DateTime at) => AppNotification(
        id: id,
        type: type,
        title: title,
        body: body,
        jobId: jobId,
        applicationId: applicationId,
        readAt: readAt ?? at,
        createdAt: createdAt,
      );
}

List<AppNotification> parseNotifications(Object? body) {
  final rows = body is Map ? body['data'] as List? ?? const [] : const [];
  return [
    for (final row in rows)
      AppNotification.fromJson(row as Map<String, dynamic>),
  ];
}

/// Notifications list. Empty while signed out. Marking read is
/// optimistic and rolls back if the server refuses.
final notificationsProvider =
    AsyncNotifierProvider<Notifications, List<AppNotification>>(
        Notifications.new);

class Notifications extends AsyncNotifier<List<AppNotification>> {
  @override
  Future<List<AppNotification>> build() async {
    final user = await ref.watch(sessionProvider.future);
    if (user == null) return const [];
    final response = await ref
        .read(sessionProvider.notifier)
        .getAuthed<Map<String, dynamic>>('/api/v1/notifications?limit=50');
    return parseNotifications(response.data);
  }

  Future<void> markRead(String notificationId) async {
    final current = state.valueOrNull;
    if (current == null) return;
    final target = current.where((n) => n.id == notificationId).firstOrNull;
    if (target == null || !target.unread) return;
    final now = DateTime.now();
    state = AsyncData([
      for (final n in current) n.id == notificationId ? n.markRead(now) : n,
    ]);
    try {
      await ref
          .read(sessionProvider.notifier)
          .patchAuthed('/api/v1/notifications/$notificationId/read');
    } catch (_) {
      state = AsyncData(current);
      rethrow;
    } finally {
      ref.invalidate(unreadNotificationsProvider);
    }
  }

  Future<void> markAllRead() async {
    final current = state.valueOrNull;
    if (current == null || current.every((n) => !n.unread)) return;
    final now = DateTime.now();
    state = AsyncData([for (final n in current) n.markRead(now)]);
    try {
      await ref
          .read(sessionProvider.notifier)
          .postAuthed('/api/v1/notifications/read-all');
    } catch (_) {
      state = AsyncData(current);
      rethrow;
    } finally {
      ref.invalidate(unreadNotificationsProvider);
    }
  }
}

/// Unread badge count from GET /api/v1/notifications/unread-count.
final unreadNotificationsProvider =
    FutureProvider.autoDispose<int>((ref) async {
  final user = await ref.watch(sessionProvider.future);
  if (user == null) return 0;
  final response = await ref
      .read(sessionProvider.notifier)
      .getAuthed<Map<String, dynamic>>('/api/v1/notifications/unread-count');
  final data = response.data?['data'];
  return data is Map ? (data['unread'] as num?)?.toInt() ?? 0 : 0;
});
