class Job {
  Job.fromJson(Map<String, dynamic> j)
      : id = j['id'] as int,
        title = _text(j['title']) ?? 'Part-time job',
        category = _text(j['cat']),
        pay = _text(j['pay']),
        schedule = _text(j['when']),
        place = _text(j['place']),
        description = _text(j['desc']),
        employer = _text(j['byName']),
        status = _text(j['status']) ?? 'open',
        applied = j['applied'] == 1,
        mine = j['mine'] == 1,
        created = (j['created'] as num?)?.toInt() ?? 0;

  final int id, created;
  final String title;
  final String? category, pay, schedule, place, description, employer;
  final String status;
  final bool applied, mine;

  String get payLabel => pay == null ? 'Pay not listed' : (RegExp(r'^\d').hasMatch(pay!) ? '₹$pay' : pay!);
  num get payAmount => num.tryParse(RegExp(r'\d+').stringMatch((pay ?? '').replaceAll(',', '')) ?? '') ?? -1;

  static String? _text(Object? v) => (v == null || '$v'.trim().isEmpty) ? null : '$v';
}
