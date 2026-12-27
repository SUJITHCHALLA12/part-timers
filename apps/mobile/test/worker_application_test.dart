import 'package:flutter_test/flutter_test.dart';
import '../lib/features/worker/applications.dart';

void main() {
  test('parses safe application fields and formats integer paise', () {
    final application = WorkerApplication.fromJson({
      'id': 'application-id',
      'job_id': 'job-id',
      'title': 'Evening shop helper',
      'category': 'retail',
      'pay_amount_paise': 12345,
      'pay_period': 'hour',
      'area': 'Tadipatri',
      'status': 'applied',
      'created_at': '2026-12-27T08:00:00.000Z',
      'starts_at': null,
    });

    expect(application.id, 'application-id');
    expect(application.jobId, 'job-id');
    expect(application.status, 'applied');
    expect(application.pay, '₹123.45 / hour');
    expect(application.startsAt, isNull);
  });
}
