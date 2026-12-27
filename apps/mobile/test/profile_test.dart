import 'package:flutter_test/flutter_test.dart';
import '../lib/features/worker/profile.dart';

void main() {
  test('parses the server profile and reports completion from saved fields', () {
    final profile = MyProfile.fromJson({
      'id': 'user-id',
      'role': 'worker',
      'display_name': 'Asha',
      'area': 'Central',
    });

    expect(profile.displayName, 'Asha');
    expect(profile.area, 'Central');
    expect(profile.complete, isTrue);
  });

  test('profile stays incomplete until both fields exist', () {
    final profile = MyProfile.fromJson({
      'id': 'user-id',
      'role': 'worker',
      'display_name': 'Asha',
      'area': null,
    });

    expect(profile.complete, isFalse);
  });
}
