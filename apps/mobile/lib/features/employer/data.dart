export '../applications/contact.dart' show HiredContact, parseHiredContact;

/// Payload building and validation for posting a job to
/// POST /api/v1/jobs (employer role required).
class PostJobInput {
  const PostJobInput({
    required this.title,
    required this.category,
    required this.description,
    required this.payRupees,
    required this.payPeriod,
    required this.area,
    required this.latText,
    required this.lngText,
    required this.headcount,
    required this.shiftStartTime,
    required this.shiftEndTime,
    required this.payTiming,
    this.whenText = '',
  });

  final String title, category, description, payRupees, payPeriod, area;
  final String latText, lngText, whenText;
  final String shiftStartTime, shiftEndTime, payTiming;
  final int headcount;

  /// First validation problem, or null when the input can be sent.
  /// Mirrors the API schema so users get a clear message before a round trip.
  String? get problem {
    if (title.trim().length < 3) return 'Add a job title (at least 3 characters).';
    if (category.trim().isEmpty) return 'Pick a category.';
    final pay = double.tryParse(payRupees.trim());
    if (pay == null || pay <= 0) return 'Add pay as a number above zero, e.g. 150.';
    if (area.trim().isEmpty) return 'Add the area where the work is.';
    final lat = double.tryParse(latText.trim());
    final lng = double.tryParse(lngText.trim());
    if (lat == null || lng == null) {
      return 'Add the job location coordinates. Long-press the spot in '
          'Google Maps to copy them, e.g. 14.6819, 77.6006.';
    }
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return 'Those coordinates look wrong. Latitude is -90 to 90, longitude -180 to 180.';
    }
    if (lat == 0 && lng == 0) return 'Location cannot be unset (0, 0).';
    if (headcount < 1 || headcount > 100) return 'Workers needed must be 1 to 100.';
    final time = RegExp(r'^([01]\d|2[0-3]):[0-5]\d$');
    if (!time.hasMatch(shiftStartTime) || !time.hasMatch(shiftEndTime)) {
      return 'Add the shift start and end time.';
    }
    if (shiftStartTime == shiftEndTime) {
      return 'Shift end must differ from shift start. An end earlier than the start means the shift ends the next day.';
    }
    if (!const ['end_of_shift', 'daily', 'weekly', 'monthly', 'on_completion'].contains(payTiming)) {
      return 'Pick when the worker is paid.';
    }
    return null;
  }

  Map<String, Object?> toJson() {
    final pay = double.parse(payRupees.trim());
    final when = whenText.trim();
    final desc = description.trim();
    return {
      'title': title.trim(),
      'category': category.trim(),
      'description': [if (desc.isNotEmpty) desc, if (when.isNotEmpty) 'When: $when'].join('\n'),
      // Money is integer paise everywhere; never send float rupees.
      'pay_amount_paise': (pay * 100).round(),
      'pay_period': payPeriod,
      'area': area.trim(),
      'lat': double.parse(latText.trim()),
      'lng': double.parse(lngText.trim()),
      'headcount': headcount,
      'shift_start_time': shiftStartTime,
      'shift_end_time': shiftEndTime,
      'pay_timing': payTiming,
    };
  }
}

/// One of the employer's own jobs, from GET /api/v1/employer/jobs.
/// The API returns no phone or exact location here.
class EmployerJob {
  const EmployerJob({
    required this.id,
    required this.title,
    required this.category,
    required this.description,
    required this.payAmountPaise,
    required this.payPeriod,
    required this.area,
    required this.headcount,
    required this.status,
    required this.applicantCount,
    required this.createdAt,
    this.startsAt,
    this.endsAt,
    this.shiftStartTime,
    this.shiftEndTime,
    this.payTiming,
  });

  factory EmployerJob.fromJson(Map<String, dynamic> json) => EmployerJob(
        id: json['id'] as String,
        title: json['title'] as String,
        category: json['category'] as String,
        description: json['description'] as String? ?? '',
        payAmountPaise: (json['pay_amount_paise'] as num).toInt(),
        payPeriod: json['pay_period'] as String,
        area: json['area'] as String,
        headcount: (json['headcount'] as num).toInt(),
        status: json['status'] as String,
        applicantCount: (json['applicant_count'] as num?)?.toInt() ?? 0,
        createdAt: DateTime.parse(json['created_at'] as String).toLocal(),
        startsAt: json['starts_at'] == null
            ? null
            : DateTime.parse(json['starts_at'] as String).toLocal(),
        endsAt: json['ends_at'] == null
            ? null
            : DateTime.parse(json['ends_at'] as String).toLocal(),
        // Null on jobs posted before shift/pay-timing existed.
        shiftStartTime: _shiftTime(json['shift_start_time']),
        shiftEndTime: _shiftTime(json['shift_end_time']),
        payTiming: json['pay_timing'] as String?,
      );

  static String? _shiftTime(Object? value) =>
      value is String && value.length >= 5 ? value.substring(0, 5) : null;

  final String id, title, category, description, payPeriod, area, status;
  final int payAmountPaise, headcount, applicantCount;
  final DateTime createdAt;
  final DateTime? startsAt, endsAt;
  final String? shiftStartTime, shiftEndTime, payTiming;

  bool get isOpen => status == 'open';
  bool get isClosed => status == 'closed';

  String get pay {
    final rupees = payAmountPaise / 100;
    final amount =
        payAmountPaise % 100 == 0 ? rupees.toStringAsFixed(0) : rupees.toStringAsFixed(2);
    return '₹$amount / $payPeriod';
  }

  String get statusLabel => jobStatusLabel(status);
}

String jobStatusLabel(String status) => switch (status) {
      'open' => 'Open',
      'filled' => 'Filled',
      'closed' => 'Closed',
      _ => status,
    };

/// Dashboard counts derived from the employer's real job list.
({int openPosts, int totalApplicants}) employerStats(List<EmployerJob> jobs) => (
      openPosts: jobs.where((job) => job.isOpen).length,
      totalApplicants: jobs.fold<int>(0, (sum, job) => sum + job.applicantCount),
    );

List<EmployerJob> parseEmployerJobs(Object? body) {
  final rows = body is Map ? body['data'] as List? ?? const [] : const [];
  return [
    for (final row in rows) EmployerJob.fromJson(row as Map<String, dynamic>),
  ];
}

/// One applicant for a job, from GET /api/v1/jobs/:jobId/applications.
/// The API provides name and area only: no phone, distance or rating
/// before a hire is confirmed.
class JobApplicant {
  const JobApplicant({
    required this.id,
    required this.status,
    required this.createdAt,
    this.workerName,
    this.workerArea,
    this.workerPhotoUrl,
  });

  factory JobApplicant.fromJson(Map<String, dynamic> json) => JobApplicant(
        id: json['id'] as String,
        status: json['status'] as String,
        createdAt: DateTime.parse(json['created_at'] as String).toLocal(),
        workerName: json['worker_name'] as String?,
        workerArea: json['worker_area'] as String?,
        workerPhotoUrl: json['worker_photo_url'] as String?,
      );

  final String id, status;
  final DateTime createdAt;
  final String? workerName, workerArea, workerPhotoUrl;

  String get displayName =>
      workerName == null || workerName!.trim().isEmpty ? 'Worker' : workerName!.trim();
  String get displayArea =>
      workerArea == null || workerArea!.trim().isEmpty ? 'Area not shared' : workerArea!.trim();
  String get statusLabel => applicantStatusLabel(status);

  // Mirrors the API transition rules; the server still has the final say.
  // There is no direct hire: the employer offers, the worker accepts.
  bool get canShortlist => status == 'applied';
  bool get canOffer => status == 'shortlisted';
  bool get canReject =>
      status == 'applied' || status == 'shortlisted' || status == 'offered';
  bool get canRevealContact => status == 'hired';
  bool get canMessage => status == 'hired' || status == 'completed';
  bool get canComplete => status == 'hired';
  bool get canRate => status == 'completed';
}

/// Payload building and validation for editing an open job via
/// PATCH /api/v1/jobs/:jobId. Area and location are left untouched:
/// the edit form does not collect coordinates, and changing only the
/// displayed area would leave nearby search using the old point.
///
/// Shift/pay-timing mirror the post form and the PATCH contract: the
/// fields are optional on edit, the shift bounds go together, and
/// stored values cannot be cleared back to null. Jobs posted before
/// shift/pay-timing existed may have nulls; leaving all three empty
/// omits them so the stored nulls stay untouched and a typo fix is
/// never blocked, while filling in any one requires all three.
class EditJobInput {
  const EditJobInput({
    required this.title,
    required this.category,
    required this.description,
    required this.payRupees,
    required this.payPeriod,
    required this.headcount,
    this.shiftStartTime = '',
    this.shiftEndTime = '',
    this.payTiming = '',
  });

  final String title, category, description, payRupees, payPeriod;
  final String shiftStartTime, shiftEndTime, payTiming;
  final int headcount;

  String? get problem {
    if (title.trim().length < 3) {
      return 'Add a job title (at least 3 characters).';
    }
    if (category.trim().isEmpty) return 'Pick a category.';
    final pay = double.tryParse(payRupees.trim());
    if (pay == null || pay <= 0) {
      return 'Add pay as a number above zero, e.g. 150.';
    }
    if (headcount < 1 || headcount > 100) {
      return 'Workers needed must be 1 to 100.';
    }
    if (shiftStartTime.isEmpty && shiftEndTime.isEmpty && payTiming.isEmpty) {
      return null;
    }
    final time = RegExp(r'^([01]\d|2[0-3]):[0-5]\d$');
    if (!time.hasMatch(shiftStartTime) || !time.hasMatch(shiftEndTime)) {
      return 'Add the shift start and end time.';
    }
    if (shiftStartTime == shiftEndTime) {
      return 'Shift end must differ from shift start. An end earlier than the start means the shift ends the next day.';
    }
    if (!const ['end_of_shift', 'daily', 'weekly', 'monthly', 'on_completion'].contains(payTiming)) {
      return 'Pick when the worker is paid.';
    }
    return null;
  }

  Map<String, Object?> toJson() => {
        'title': title.trim(),
        'category': category.trim(),
        'description': description.trim(),
        // Money is integer paise everywhere; never send float rupees.
        'pay_amount_paise': (double.parse(payRupees.trim()) * 100).round(),
        'pay_period': payPeriod,
        'headcount': headcount,
        // All three together or not at all; `problem` blocks partial
        // input before this is sent.
        if (shiftStartTime.isNotEmpty &&
            shiftEndTime.isNotEmpty &&
            payTiming.isNotEmpty) ...{
          'shift_start_time': shiftStartTime,
          'shift_end_time': shiftEndTime,
          'pay_timing': payTiming,
        },
      };
}

String applicantStatusLabel(String status) => switch (status) {
      'applied' => 'Applied',
      'shortlisted' => 'Shortlisted',
      'offered' => 'Offer sent',
      'hired' => 'Hired',
      'completed' => 'Completed',
      'no_show' => 'No-show',
      'rejected' => 'Rejected',
      'withdrawn' => 'Withdrawn',
      'declined' => 'Offer declined',
      _ => status,
    };

List<JobApplicant> parseJobApplicants(Object? body) {
  final rows = body is Map ? body['data'] as List? ?? const [] : const [];
  return [
    for (final row in rows) JobApplicant.fromJson(row as Map<String, dynamic>),
  ];
}
