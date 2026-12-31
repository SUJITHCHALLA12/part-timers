import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../auth/session.dart';
import 'data.dart';

/// Saved jobs from GET /api/v1/me/saved-jobs. Empty while signed out;
/// the screens prompt for sign-in instead of calling an endpoint that
/// would refuse. Toggling is optimistic and rolls back on failure, so
/// the bookmark never claims a save the server did not accept.
final savedJobsProvider =
    AsyncNotifierProvider<SavedJobs, List<GuestJob>>(SavedJobs.new);

class SavedJobs extends AsyncNotifier<List<GuestJob>> {
  @override
  Future<List<GuestJob>> build() async {
    final user = await ref.watch(sessionProvider.future);
    if (user == null) return const [];
    final response = await ref
        .read(sessionProvider.notifier)
        .getAuthed<Map<String, dynamic>>('/api/v1/me/saved-jobs');
    return parseSavedJobs(response.data);
  }

  bool isSaved(String jobId) =>
      state.valueOrNull?.any((job) => job.id == jobId) ?? false;

  Future<void> toggle(GuestJob job) async {
    // Wait for any in-flight load (e.g. just after sign-in) so its
    // result cannot overwrite the optimistic toggle below.
    final current = await future;
    final saved = current.any((j) => j.id == job.id);
    state = AsyncData(saved
        ? [for (final j in current) if (j.id != job.id) j]
        : [job, ...current]);
    try {
      final session = ref.read(sessionProvider.notifier);
      if (saved) {
        await session.deleteAuthed('/api/v1/jobs/${job.id}/save');
      } else {
        await session.postAuthed('/api/v1/jobs/${job.id}/save');
      }
    } catch (_) {
      state = AsyncData(current);
      rethrow;
    }
  }
}

List<GuestJob> parseSavedJobs(Object? body) {
  final rows = body is Map ? body['data'] as List? ?? const [] : const [];
  return [
    for (final row in rows) GuestJob.fromJson(row as Map<String, dynamic>),
  ];
}
