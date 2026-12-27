import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:part_timers_mobile/main.dart';

void main() {
  testWidgets('app boots to the tab shell', (tester) async {
    await tester.pumpWidget(const PartTimersApp());
    expect(find.byType(NavigationBar), findsOneWidget);
  });
}
