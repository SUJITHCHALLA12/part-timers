import 'package:flutter_test/flutter_test.dart';
import 'package:part_timers_mobile/features/payments/screens.dart';

void main() {
  test('billing body clears saved GSTIN only when asked', () {
    expect(billingBody('Shop', '', true),
        {'billing_name': 'Shop', 'clear_gstin': true});
    expect(billingBody('Shop', '', false), {'billing_name': 'Shop'});
    expect(billingBody('Shop', '27ABCDE1234F1Z5', true),
        {'billing_name': 'Shop', 'gstin': '27ABCDE1234F1Z5'});
  });
}
