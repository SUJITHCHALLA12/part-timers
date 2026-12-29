import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:part_timers_mobile/main.dart';

void main() {
  testWidgets('back walks tabs home, double back at home exits',
      (tester) async {
    final platformCalls = <String>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async {
        platformCalls.add(call.method);
        return null;
      },
    );
    addTearDown(() => tester.binding.defaultBinaryMessenger
        .setMockMethodCallHandler(SystemChannels.platform, null));

    FlutterSecureStorage.setMockInitialValues({'onboarded': '1'});
    await tester.pumpWidget(const PartTimersApp());
    await tester.pump();

    NavigationBar bar() =>
        tester.widget<NavigationBar>(find.byType(NavigationBar));
    Future<void> systemBack() async {
      await tester.state<NavigatorState>(find.byType(Navigator).first).maybePop();
      await tester.pump();
    }

    // Non-home tab: single back returns Home, does not exit.
    await tester.tap(find.text('Jobs'));
    await tester.pump();
    expect(bar().selectedIndex, 1);
    await systemBack();
    expect(bar().selectedIndex, 0);
    expect(platformCalls, isNot(contains('SystemNavigator.pop')));

    // Home: first back shows the hint, second back exits.
    await systemBack();
    expect(find.text('Press back again to exit'), findsOneWidget);
    expect(platformCalls, isNot(contains('SystemNavigator.pop')));
    await systemBack();
    expect(platformCalls, contains('SystemNavigator.pop'));

    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 3));
  });
}
