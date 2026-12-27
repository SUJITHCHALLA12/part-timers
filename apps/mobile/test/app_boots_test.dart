import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:part_timers_mobile/main.dart';

void main() {
  testWidgets('app boots to the tab shell', (tester) async {
    FlutterSecureStorage.setMockInitialValues({'onboarded': '1'});
    await tester.pumpWidget(const PartTimersApp());
    await tester.pump();
    expect(find.byType(NavigationBar), findsOneWidget);
    await tester.pumpWidget(const SizedBox()); // dispose: cancels timers
    await tester.pump(const Duration(seconds: 1));
  });
}
