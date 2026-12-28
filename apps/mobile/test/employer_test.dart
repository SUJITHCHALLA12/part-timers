import 'package:flutter_test/flutter_test.dart';
import '../lib/features/employer/data.dart';

Map<String, dynamic> jobJson({
  String id = 'job-1',
  String status = 'open',
  int applicantCount = 3,
}) =>
    {
      'id': id,
      'title': 'Cafe helper, weekends',
      'category': 'Cafe',
      'description': 'Counter help',
      'pay_amount_paise': 12050,
      'pay_period': 'hour',
      'area': 'Tadipatri',
      'starts_at': null,
      'ends_at': null,
      'headcount': 2,
      'status': status,
      'created_at': '2026-12-28T08:00:00.000Z',
      'applicant_count': applicantCount,
    };

void main() {
  test('parses employer jobs and formats integer paise', () {
    final jobs = parseEmployerJobs({
      'data': [jobJson()],
    });
    expect(jobs, hasLength(1));
    expect(jobs.single.title, 'Cafe helper, weekends');
    expect(jobs.single.pay, '₹120.50 / hour');
    expect(jobs.single.applicantCount, 3);
    expect(jobs.single.headcount, 2);
    expect(jobs.single.isOpen, isTrue);
    expect(jobs.single.statusLabel, 'Open');
    expect(jobs.single.startsAt, isNull);
  });

  test('dashboard stats count open posts and all applicants', () {
    final jobs = parseEmployerJobs({
      'data': [
        jobJson(id: 'a', status: 'open', applicantCount: 3),
        jobJson(id: 'b', status: 'filled', applicantCount: 2),
        jobJson(id: 'c', status: 'closed', applicantCount: 1),
      ],
    });
    final stats = employerStats(jobs);
    expect(stats.openPosts, 1);
    expect(stats.totalApplicants, 6);
    expect(employerStats(const []).openPosts, 0);
  });

  test('empty or malformed job bodies parse as no jobs', () {
    expect(parseEmployerJobs({'data': []}), isEmpty);
    expect(parseEmployerJobs(null), isEmpty);
    expect(parseEmployerJobs('nope'), isEmpty);
  });

  test('applicants expose name and area only, never a phone', () {
    final applicants = parseJobApplicants({
      'data': [
        {
          'id': 'app-1',
          'status': 'applied',
          'created_at': '2026-12-28T08:00:00.000Z',
          'worker_name': 'Asha',
          'worker_area': 'Old Town',
        },
        {
          'id': 'app-2',
          'status': 'hired',
          'created_at': '2026-12-28T09:00:00.000Z',
          'worker_name': null,
          'worker_area': null,
        },
      ],
    });
    expect(applicants.first.displayName, 'Asha');
    expect(applicants.first.displayArea, 'Old Town');
    expect(applicants.last.displayName, 'Worker');
    expect(applicants.last.displayArea, 'Area not shared');
    // Contact is revealable only after hiring.
    expect(applicants.first.canRevealContact, isFalse);
    expect(applicants.last.canRevealContact, isTrue);
  });

  test('applicant actions mirror the API transition rules', () {
    JobApplicant withStatus(String status) => JobApplicant(
          id: 'app',
          status: status,
          createdAt: DateTime.utc(2026, 12, 28),
        );
    // No direct hire: shortlist first, then offer; the worker accepts.
    expect(withStatus('applied').canShortlist, isTrue);
    expect(withStatus('applied').canOffer, isFalse);
    expect(withStatus('applied').canReject, isTrue);
    expect(withStatus('shortlisted').canShortlist, isFalse);
    expect(withStatus('shortlisted').canOffer, isTrue);
    expect(withStatus('shortlisted').canReject, isTrue);
    expect(withStatus('offered').canOffer, isFalse);
    expect(withStatus('offered').canReject, isTrue);
    expect(withStatus('offered').canRevealContact, isFalse);
    for (final status in ['hired', 'rejected', 'withdrawn', 'declined']) {
      expect(withStatus(status).canShortlist, isFalse, reason: status);
      expect(withStatus(status).canOffer, isFalse, reason: status);
      expect(withStatus(status).canReject, isFalse, reason: status);
    }
    expect(applicantStatusLabel('shortlisted'), 'Shortlisted');
    expect(applicantStatusLabel('offered'), 'Offer sent');
    expect(applicantStatusLabel('declined'), 'Offer declined');
    expect(jobStatusLabel('filled'), 'Filled');
  });

  test('hired contact parses phone and area', () {
    final contact = parseHiredContact({
      'data': {'contact_phone': 'phone-value', 'area': 'Tadipatri', 'lat': 1, 'lng': 2},
    });
    expect(contact.phone, 'phone-value');
    expect(contact.area, 'Tadipatri');
    const dialable = HiredContact(phone: '+91 98123 45678', area: 'Tadipatri');
    expect(dialable.callUri.toString(), 'tel:+919812345678');
    expect(dialable.whatsAppUri.toString(), 'https://wa.me/919812345678');
    expect(() => parseHiredContact({'data': null}), throwsFormatException);
  });
}
