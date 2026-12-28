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
    this.whenText = '',
  });

  final String title, category, description, payRupees, payPeriod, area;
  final String latText, lngText, whenText;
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
    };
  }
}
