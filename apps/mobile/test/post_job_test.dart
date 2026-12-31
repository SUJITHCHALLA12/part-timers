import 'package:flutter_test/flutter_test.dart';
import '../lib/features/employer/data.dart';

PostJobInput input({
  String title = 'Cafe helper',
  String pay = '150',
  String area = 'Tadipatri',
  String lat = '14.6819',
  String lng = '77.6006',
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
    );

void main() {
  test('valid input builds the API payload with integer paise', () {
    final job = input(pay: '150.50');
    expect(job.problem, isNull);
    final json = job.toJson();
    expect(json['title'], 'Cafe helper');
    expect(json['pay_amount_paise'], 15050);
    expect(json['pay_period'], 'hour');
    expect(json['lat'], 14.682); // coarse-rounded ~110m
    expect(json['lng'], 77.601);
    expect(json['headcount'], 2);
    expect(json['description'], contains('When: Sat-Sun 10am-4pm'));
  });

  test('coarseCoord rounds to 3 decimals', () {
    expect(coarseCoord(14.68194), 14.682);
    expect(coarseCoord(-0.0004), 0.0);
  });

  test('validation mirrors the API schema', () {
    expect(input(title: 'ab').problem, contains('title'));
    expect(input(pay: '0').problem, contains('pay'));
    expect(input(pay: 'abc').problem, contains('pay'));
    expect(input(area: ' ').problem, contains('area'));
    expect(input(lat: '').problem, contains('location'));
    expect(input(lat: '91').problem, contains('coordinates'));
    expect(input(lat: '0', lng: '0').problem, contains('unset'));
  });
}
