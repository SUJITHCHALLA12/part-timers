import 'package:flutter_test/flutter_test.dart';
import 'package:part_timers_mobile/main.dart';

void main() {
  testWidgets('app boots to the login screen', (tester) async {
    await tester.pumpWidget(const PartTimersApp());
    await tester.pumpAndSettle();
    expect(find.text('Login'), findsOneWidget);
    expect(find.text('Part-Timers'), findsOneWidget);
  });
}
