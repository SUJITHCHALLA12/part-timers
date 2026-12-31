import 'package:flutter_test/flutter_test.dart';
import '../lib/features/employer/data.dart';

PostJobInput input({
  String title = 'Cafe helper',
  String pay = '150',
  String area = 'Tadipatri',
  String lat = '14.6819',
  String lng = '77.6006',
  String shiftStart = '10:00',
  String shiftEnd = '16:00',
  String payTiming = 'daily',
}) =>
    PostJobInput(
      title: title,
      category: 'Cafe',
      description: 'Weekend counter help',
      payRupees: pay,
      payPeriod: 'hour',
      area: area,
      latText: lat,
      lngText: lng,
      headcount: 2,
      whenText: 'Sat-Sun 10am-4pm',
      shiftStartTime: shiftStart,
      shiftEndTime: shiftEnd,
      payTiming: payTiming,
    );

void main() {
  test('valid input builds the API payload with integer paise', () {
    final job = input(pay: '150.50');
    expect(job.problem, isNull);
    final json = job.toJson();
    expect(json['title'], 'Cafe helper');
    expect(json['pay_amount_paise'], 15050);
    expect(json['pay_period'], 'hour');
    expect(json['lat'], 14.6819);
    expect(json['lng'], 77.6006);
    expect(json['headcount'], 2);
    expect(json['shift_start_time'], '10:00');
    expect(json['shift_end_time'], '16:00');
    expect(json['pay_timing'], 'daily');
    expect(json['description'], contains('When: Sat-Sun 10am-4pm'));
  });

  test('validation mirrors the API schema', () {
    expect(input(title: 'ab').problem, contains('title'));
    expect(input(pay: '0').problem, contains('pay'));
    expect(input(shiftStart: '').problem, contains('shift'));
    expect(input(shiftEnd: '10:00').problem, contains('differ'));
    expect(input(payTiming: 'later').problem, contains('paid'));
    expect(input(pay: 'abc').problem, contains('pay'));
    expect(input(area: ' ').problem, contains('area'));
    expect(input(lat: '').problem, contains('coordinates'));
    expect(input(lat: '91').problem, contains('coordinates'));
    expect(input(lat: '0', lng: '0').problem, contains('unset'));
  });
}
