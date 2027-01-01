import 'package:flutter_test/flutter_test.dart';
import '../lib/features/account/notifications.dart';
import '../lib/features/applications/outcome.dart';
import '../lib/features/employer/data.dart';
import '../lib/features/jobs/saved.dart';
import '../lib/features/worker/applications.dart';

void main() {
  test('saved jobs parse the saved-jobs list shape, closed included', () {
    final jobs = parseSavedJobs({
      'data': [
        {
          'id': 'job-1',
          'title': 'Cafe helper',
          'category': 'cooking',
          'description': 'Counter help',
          'pay_amount_paise': 15000,
          'pay_period': 'hour',
          'area': 'Tadipatri',
          'starts_at': null,
          'status': 'closed',
          'employer_name': 'Cafe',
          'saved_at': '2026-12-31T08:00:00.000Z',
        },
      ],
    });
    expect(jobs, hasLength(1));
    expect(jobs.single.pay, '₹150 / hour');
    expect(jobs.single.status, 'closed');
    expect(jobs.single.statusLabel, 'Closed');
    expect(parseSavedJobs(null), isEmpty);
  });

  test('notifications parse, unread and route by type', () {
    final list = parseNotifications({
      'data': [
        {
          'id': 'n1',
          'type': 'offer_received',
          'title': 'Offer received',
          'body': 'You have an offer.',
          'job_id': 'job-1',
          'application_id': 'app-1',
          'read_at': null,
          'created_at': '2026-12-31T08:00:00.000Z',
        },
        {
          'id': 'n2',
          'type': 'application_received',
          'title': 'New applicant',
          'body': 'Someone applied.',
          'job_id': 'job-1',
          'application_id': 'app-2',
          'read_at': '2026-12-31T09:00:00.000Z',
          'created_at': '2026-12-31T08:30:00.000Z',
        },
      ],
    });
    expect(list[0].unread, isTrue);
    expect(list[0].route, '/applications');
    expect(list[1].unread, isFalse);
    expect(list[1].route, '/applicants');
    expect(parseNotifications('nope'), isEmpty);
  });

  test('ratings parse score and comment', () {
    final ratings = parseRatings({
      'data': [
        {
          'id': 'r1',
          'application_id': 'app-1',
          'rater_id': 'user-1',
          'ratee_id': 'user-2',
          'score': 5,
          'comment': 'Great work',
          'created_at': '2026-12-31T08:00:00.000Z',
        },
      ],
    });
    expect(ratings.single.score, 5);
    expect(ratings.single.comment, 'Great work');
    expect(parseRatings(null), isEmpty);
  });

  test('edit job input validates and sends integer paise, no location', () {
    const input = EditJobInput(
      title: 'Cafe helper, weekends',
      category: 'cooking',
      description: 'Counter help',
      payRupees: '150.50',
      payPeriod: 'hour',
      headcount: 2,
    );
    expect(input.problem, isNull);
    final json = input.toJson();
    expect(json['pay_amount_paise'], 15050);
    expect(json.containsKey('area'), isFalse);
    expect(json.containsKey('lat'), isFalse);
    expect(json.containsKey('lng'), isFalse);
    // No shift/pay-timing given: omitted, stored values untouched.
    expect(json.containsKey('shift_start_time'), isFalse);
    expect(json.containsKey('pay_timing'), isFalse);

    const withShift = EditJobInput(
      title: 'Night guard',
      category: 'other',
      description: '',
      payRupees: '500',
      payPeriod: 'shift',
      headcount: 1,
      shiftStartTime: '22:00',
      shiftEndTime: '06:00',
      payTiming: 'end_of_shift',
    );
    expect(withShift.problem, isNull);
    expect(withShift.toJson()['shift_start_time'], '22:00');
    expect(withShift.toJson()['shift_end_time'], '06:00');
    expect(withShift.toJson()['pay_timing'], 'end_of_shift');

    EditJobInput partial({
      String start = '',
      String end = '',
      String timing = '',
    }) =>
        EditJobInput(
          title: 'Cafe helper',
          category: 'cooking',
          description: '',
          payRupees: '150',
          payPeriod: 'hour',
          headcount: 1,
          shiftStartTime: start,
          shiftEndTime: end,
          payTiming: timing,
        );
    expect(partial(start: '09:00', timing: 'daily').problem,
        contains('shift'));
    expect(partial(timing: 'daily').problem, contains('shift'));
    expect(partial(start: '09:00', end: '09:00', timing: 'daily').problem,
        contains('differ'));
    expect(partial(start: '09:00', end: '17:00').problem, contains('paid'));
    expect(
        partial(start: '09:00', end: '17:00', timing: 'later').problem,
        contains('paid'));

    const bad = EditJobInput(
      title: 'Hi',
      category: 'cooking',
      description: '',
      payRupees: '0',
      payPeriod: 'hour',
      headcount: 0,
    );
    expect(bad.problem, isNotNull);
  });

  test('completed and no-show states label and gate rating', () {
    WorkerApplication withStatus(String status) =>
        WorkerApplication.fromJson({
          'id': 'app-1',
          'job_id': 'job-1',
          'title': 'Shop helper',
          'category': 'shop_helper',
          'pay_amount_paise': 10000,
          'pay_period': 'hour',
          'area': 'Tadipatri',
          'status': status,
          'created_at': '2026-12-31T08:00:00.000Z',
          'starts_at': null,
        });
    expect(withStatus('hired').canComplete, isTrue);
    expect(withStatus('hired').canRate, isFalse);
    expect(withStatus('completed').statusLabel, 'Completed');
    expect(withStatus('completed').canRate, isTrue);
    expect(withStatus('no_show').statusLabel, 'No-show');
    expect(withStatus('no_show').canRate, isFalse);
    expect(applicantStatusLabel('completed'), 'Completed');
    expect(applicantStatusLabel('no_show'), 'No-show');
  });

  test('employer jobs parse shift/pay-timing, legacy nulls included', () {
    Map<String, dynamic> row(Map<String, Object?> extra) => {
          'id': 'job-1',
          'title': 'Cafe helper',
          'category': 'cooking',
          'description': '',
          'pay_amount_paise': 15000,
          'pay_period': 'hour',
          'area': 'Tadipatri',
          'headcount': 1,
          'status': 'open',
          'applicant_count': 0,
          'created_at': '2027-01-01T08:00:00.000Z',
          ...extra,
        };
    final jobs = parseEmployerJobs({
      'data': [
        row({
          'shift_start_time': '09:00',
          'shift_end_time': '17:00',
          'pay_timing': 'weekly',
        }),
        row({
          'shift_start_time': null,
          'shift_end_time': null,
          'pay_timing': null,
        }),
      ],
    });
    expect(jobs[0].shiftStartTime, '09:00');
    expect(jobs[0].shiftEndTime, '17:00');
    expect(jobs[0].payTiming, 'weekly');
    expect(jobs[1].shiftStartTime, isNull);
    expect(jobs[1].payTiming, isNull);
  });
}
