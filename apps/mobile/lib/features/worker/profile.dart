import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../auth/session.dart';

class MyProfile {
  const MyProfile(
      {required this.id, required this.role, this.displayName, this.area});

  factory MyProfile.fromJson(Map<String, dynamic> json) => MyProfile(
        id: json['id'] as String,
        role: json['role'] as String,
        displayName: json['display_name'] as String?,
        area: json['area'] as String?,
      );

  final String id;
  final String role;
  final String? displayName;
  final String? area;

  bool get complete =>
      (displayName?.trim().isNotEmpty ?? false) &&
      (area?.trim().isNotEmpty ?? false);
}

final myProfileProvider = FutureProvider.autoDispose<MyProfile?>((ref) async {
  final user = await ref.watch(sessionProvider.future);
  if (user == null) return null;
  final response = await ref
      .read(sessionProvider.notifier)
      .getAuthed<Map<String, dynamic>>('/api/v1/profile/me');
  return MyProfile.fromJson(response.data?['data'] as Map<String, dynamic>);
});

Future<void> saveMyProfile(WidgetRef ref,
    {required String displayName, required String area}) async {
  await ref.read(sessionProvider.notifier).patchAuthed<Map<String, dynamic>>(
        '/api/v1/profile/me',
        data: {'display_name': displayName, 'area': area},
      );
  ref.read(sessionProvider.notifier).updateDisplayName(displayName);
  ref.invalidate(myProfileProvider);
}

