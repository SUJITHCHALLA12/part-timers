import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/session.dart';

const workCategories = <String, String>{
  'delivery': 'Delivery', 'cleaning': 'Cleaning', 'cooking': 'Cooking / kitchen',
  'shop_helper': 'Shop helper', 'tutoring': 'Tutoring', 'farm': 'Farm work',
  'construction': 'Construction helper', 'event': 'Event help',
  'driving': 'Driving', 'care': 'Care help', 'other': 'Other',
};
const languages = <String, String>{
  'english': 'English', 'hindi': 'Hindi', 'telugu': 'Telugu', 'tamil': 'Tamil',
  'kannada': 'Kannada', 'malayalam': 'Malayalam', 'marathi': 'Marathi',
  'bengali': 'Bengali', 'gujarati': 'Gujarati', 'punjabi': 'Punjabi',
  'odia': 'Odia', 'urdu': 'Urdu', 'other': 'Other',
};
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const slots = <String, String>{
  'morning': 'Morning', 'afternoon': 'Afternoon',
  'evening': 'Evening', 'night': 'Night',
};

Future<Map<String, dynamic>?> _get(WidgetRef ref, String path) async {
  final res = await ref
      .read(sessionProvider.notifier)
      .getAuthed<Map<String, dynamic>>(path);
  final data = res.data?['data'];
  return data is Map ? Map<String, dynamic>.from(data) : null;
}

Future<Map<String, dynamic>?> _put(
    WidgetRef ref, String path, Map<String, dynamic> body) async {
  final res = await ref
      .read(sessionProvider.notifier)
      .putAuthed<Map<String, dynamic>>(path, data: body);
  final data = res.data?['data'];
  return data is Map ? Map<String, dynamic>.from(data) : null;
}

Future<bool> workerApplyReady(WidgetRef ref) async {
  try {
    final profile = await _get(ref, '/api/v1/me/worker-profile');
    return profile?['apply_ready'] == true;
  } catch (_) {
    return false;
  }
}

Future<bool> employerPostReady(WidgetRef ref) async {
  try {
    final profile = await _get(ref, '/api/v1/me/employer-profile');
    return profile?['post_ready'] == true;
  } catch (_) {
    return false;
  }
}

List<String> _strings(Object? value) =>
    value is List ? value.map((e) => '$e').toList() : [];

Widget _errorBox(BuildContext context, Object error, VoidCallback retry) =>
    Card(
      child: ListTile(
        leading: const Icon(Icons.cloud_off_outlined),
        title: Text(errorText(error)),
        trailing: TextButton(onPressed: retry, child: const Text('Retry')),
      ),
    );

/// Quick start: name, intent, 18+ confirm, language, area. Nothing more.
String _initials(String? name) {
  final parts = (name ?? '').trim().split(RegExp(r'\s+'))
      .where((w) => w.isNotEmpty).take(2);
  final letters = parts.map((w) => w[0].toUpperCase()).join();
  return letters.isEmpty ? '?' : letters;
}

/// Photo when set, initials otherwise. Worker photos load with auth.
class PhotoAvatar extends ConsumerWidget {
  const PhotoAvatar({super.key, required this.photoUrl, this.name, this.radius = 28});
  final String? photoUrl;
  final String? name;
  final double radius;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final fallback = CircleAvatar(
      radius: radius,
      backgroundColor: const Color(0xFFE6F4EC),
      child: Text(_initials(name),
          style: const TextStyle(color: Color(0xFF025C30),
              fontWeight: FontWeight.w700)),
    );
    if (photoUrl == null) return fallback;
    return FutureBuilder<Uint8List?>(
      future: ref.read(sessionProvider.notifier).photoBytes(photoUrl!),
      builder: (context, snap) {
        final bytes = snap.data;
        if (bytes == null) return fallback;
        return CircleAvatar(radius: radius,
            backgroundImage: MemoryImage(bytes));
      },
    );
  }
}

/// Add / change / remove own profile photo. Optional, never a gate.
class PhotoEditor extends ConsumerStatefulWidget {
  const PhotoEditor({super.key, required this.kind, this.photoUrl,
      this.name, required this.hint});
  final String kind; // worker | employer
  final String? photoUrl;
  final String? name;
  final String hint;

  @override
  ConsumerState<PhotoEditor> createState() => _PhotoEditorState();
}

class _PhotoEditorState extends ConsumerState<PhotoEditor> {
  String? url;
  bool busy = false;
  String? error;

  @override
  void initState() { super.initState(); url = widget.photoUrl; }

  Future<void> _pick(ImageSource source) async {
    final picked = await ImagePicker().pickImage(source: source,
        maxWidth: 1024, maxHeight: 1024, imageQuality: 85);
    if (picked == null) return;
    final bytes = await picked.readAsBytes();
    if (bytes.length > 2 * 1024 * 1024) {
      setState(() => error = 'Photo must be 2 MB or smaller.');
      return;
    }
    final lower = picked.name.toLowerCase();
    final type = lower.endsWith('.png')
        ? 'image/png'
        : lower.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    setState(() { busy = true; error = null; });
    try {
      final res = await ref.read(sessionProvider.notifier).putBytesAuthed(
          '/api/v1/me/${widget.kind}-profile/photo', bytes, type);
      final data = res.data?['data'];
      setState(() => url = data is Map ? data['photo_url'] as String? : url);
    } catch (e) {
      setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _remove() async {
    setState(() { busy = true; error = null; });
    try {
      await ref.read(sessionProvider.notifier)
          .deleteAuthed('/api/v1/me/${widget.kind}-profile/photo');
      setState(() => url = null);
    } catch (e) {
      setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          PhotoAvatar(photoUrl: url, name: widget.name, radius: 36),
          const SizedBox(height: 8),
          Text(widget.hint),
          if (error != null)
            Text(error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error)),
          Wrap(spacing: 8, children: [
            OutlinedButton(
              onPressed: busy ? null : () => _pick(ImageSource.gallery),
              child: Text(url == null ? 'Add photo' : 'Change photo'),
            ),
            OutlinedButton(
              onPressed: busy ? null : () => _pick(ImageSource.camera),
              child: const Text('Take photo'),
            ),
            if (url != null)
              TextButton(
                onPressed: busy ? null : _remove,
                child: Text(busy ? 'Working…' : 'Remove photo'),
              ),
          ]),
        ],
      );
}


class QuickStartScreen extends ConsumerStatefulWidget {
  const QuickStartScreen({super.key});
  @override
  ConsumerState<QuickStartScreen> createState() => _QuickStartState();
}

class _QuickStartState extends ConsumerState<QuickStartScreen> {
  final name = TextEditingController();
  final area = TextEditingController();
  String intent = 'work';
  String language = 'telugu';
  bool adult = false;
  bool loaded = false;
  bool saving = false;
  String? error;
  late Future<Map<String, dynamic>?> future;

  @override
  void initState() {
    super.initState();
    future = _get(ref, '/api/v1/me/quick-start');
  }

  @override
  void dispose() {
    name.dispose();
    area.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (name.text.trim().isEmpty) {
      setState(() => error = 'Add your name.');
      return;
    }
    if (area.text.trim().isEmpty) {
      setState(() => error = 'Add your area (not your full address).');
      return;
    }
    if (!adult) {
      setState(() => error = 'Part-Timers is for people aged 18 and above.');
      return;
    }
    setState(() { saving = true; error = null; });
    try {
      await _put(ref, '/api/v1/me/quick-start', {
        'display_name': name.text.trim(),
        'intent': intent,
        'adult_confirmed': true,
        'preferred_language': language,
        'area': area.text.trim(),
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Saved. You can add more later.')));
        context.pop(true);
      }
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Quick start')),
        body: FutureBuilder<Map<String, dynamic>?>(
          future: future,
          builder: (context, snap) {
            if (snap.connectionState == ConnectionState.waiting && !loaded) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snap.hasError && !loaded) {
              return ListView(padding: const EdgeInsets.all(16), children: [
                _errorBox(context, snap.error!, () => setState(() {
                      future = _get(ref, '/api/v1/me/quick-start');
                    })),
              ]);
            }
            if (!loaded) {
              loaded = true;
              final data = snap.data;
              name.text = data?['display_name'] as String? ?? '';
              area.text = data?['area'] as String? ?? '';
              intent = data?['intent'] as String? ?? 'work';
              language = data?['preferred_language'] as String? ?? 'telugu';
              adult = data?['adult_confirmed'] == true;
            }
            return ListView(padding: const EdgeInsets.all(16), children: [
              const Text('Just the basics. You can add more later, '
                  'only when you apply or post.'),
              const SizedBox(height: 16),
              TextField(controller: name,
                  decoration: const InputDecoration(labelText: 'Your name')),
              const SizedBox(height: 16),
              const Text('I am here to'),
              const SizedBox(height: 8),
              Wrap(spacing: 8, children: [
                for (final option in const [
                  ('work', 'Find work'), ('hire', 'Hire help'), ('both', 'Both')
                ])
                  ChoiceChip(
                    label: Text(option.$2),
                    selected: intent == option.$1,
                    onSelected: (_) => setState(() => intent = option.$1),
                  ),
              ]),
              const SizedBox(height: 16),
              DropdownButtonFormField<String>(
                initialValue: language,
                decoration: const InputDecoration(labelText: 'Preferred language'),
                items: [
                  for (final e in languages.entries)
                    DropdownMenuItem(value: e.key, child: Text(e.value))
                ],
                onChanged: (v) => setState(() => language = v ?? language),
              ),
              const SizedBox(height: 12),
              TextField(controller: area,
                  decoration: const InputDecoration(
                      labelText: 'Your area (locality only, never full address)')),
              CheckboxListTile(
                value: adult,
                onChanged: (v) => setState(() => adult = v ?? false),
                title: const Text('I confirm I am 18 or older'),
                controlAffinity: ListTileControlAffinity.leading,
                contentPadding: EdgeInsets.zero,
              ),
              if (error != null)
                Text(error!,
                    style: TextStyle(color: Theme.of(context).colorScheme.error)),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: saving ? null : _save,
                child: Text(saving ? 'Saving…' : 'Save and continue'),
              ),
            ]);
          },
        ),
      );
}

/// 7-day morning/afternoon/evening/night availability grid.
class AvailabilityGrid extends StatelessWidget {
  const AvailabilityGrid({super.key, required this.selected, required this.onChanged});
  final Set<String> selected; // "weekday:slot"
  final ValueChanged<Set<String>> onChanged;

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('When are you free?',
              style: TextStyle(fontWeight: FontWeight.w600)),
          const Text('Tap the times you can usually work.'),
          const SizedBox(height: 8),
          for (var weekday = 0; weekday < 7; weekday++)
            Row(children: [
              SizedBox(width: 44, child: Text(days[weekday])),
              for (final slot in slots.entries)
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.all(2),
                    child: FilterChip(
                      label: Text(slot.value,
                          style: const TextStyle(fontSize: 11)),
                      selected: selected.contains('$weekday:${slot.key}'),
                      onSelected: (on) {
                        final next = {...selected};
                        if (on) {
                          next.add('$weekday:${slot.key}');
                        } else {
                          next.remove('$weekday:${slot.key}');
                        }
                        onChanged(next);
                      },
                    ),
                  ),
                ),
            ]),
        ],
      );
}

Set<String> _slotSet(Object? value) => value is List
    ? value.map((s) => '${(s as Map)['weekday']}:${s['slot']}').toSet()
    : {};
List<Map<String, dynamic>> _slotList(Set<String> selected) => [
      for (final key in selected)
        {'weekday': int.parse(key.split(':')[0]), 'slot': key.split(':')[1]}
    ];

class AvailabilityScreen extends ConsumerStatefulWidget {
  const AvailabilityScreen({super.key});
  @override
  ConsumerState<AvailabilityScreen> createState() => _AvailabilityState();
}

class _AvailabilityState extends ConsumerState<AvailabilityScreen> {
  Set<String> selected = {};
  bool loaded = false;
  bool saving = false;
  String? error;
  late Future<Map<String, dynamic>?> future;

  @override
  void initState() {
    super.initState();
    future = _get(ref, '/api/v1/me/worker-profile');
  }

  Future<void> _save() async {
    setState(() { saving = true; error = null; });
    try {
      await _put(ref, '/api/v1/me/availability', {'slots': _slotList(selected)});
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Availability saved.')));
        context.pop(true);
      }
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Availability')),
        body: FutureBuilder<Map<String, dynamic>?>(
          future: future,
          builder: (context, snap) {
            if (snap.connectionState == ConnectionState.waiting && !loaded) {
              return const Center(child: CircularProgressIndicator());
            }
            if (!loaded) {
              loaded = true;
              selected = _slotSet(snap.data?['availability']);
            }
            return ListView(padding: const EdgeInsets.all(16), children: [
              AvailabilityGrid(
                  selected: selected,
                  onChanged: (v) => setState(() => selected = v)),
              if (error != null) ...[
                const SizedBox(height: 12),
                Text(error!,
                    style: TextStyle(color: Theme.of(context).colorScheme.error)),
              ],
              const SizedBox(height: 16),
              FilledButton(
                onPressed: saving ? null : _save,
                child: Text(saving ? 'Saving…' : 'Save availability'),
              ),
            ]);
          },
        ),
      );
}

Widget _chips(Map<String, String> options, List<String> value,
        ValueChanged<List<String>> onChanged, {int? max}) =>
    Wrap(spacing: 8, runSpacing: 8, children: [
      for (final e in options.entries)
        FilterChip(
          label: Text(e.value),
          selected: value.contains(e.key),
          onSelected: (on) {
            final next = [...value];
            if (on) {
              if (max == null || next.length < max) next.add(e.key);
            } else {
              next.remove(e.key);
            }
            onChanged(next);
          },
        ),
    ]);

Widget _yesNo(String label, bool? value, ValueChanged<bool?> onChanged) =>
    DropdownButtonFormField<String>(
      initialValue: value == null ? '' : (value ? 'yes' : 'no'),
      decoration: InputDecoration(labelText: '$label (optional)'),
      items: const [
        DropdownMenuItem(value: '', child: Text('Prefer not to say')),
        DropdownMenuItem(value: 'yes', child: Text('Yes')),
        DropdownMenuItem(value: 'no', child: Text('No')),
      ],
      onChanged: (v) => onChanged(v == '' || v == null ? null : v == 'yes'),
    );

/// Edit basics + your area. With [gate], this is the apply gate sheet:
/// it pops true only when the profile is apply-ready.
class WorkerProfileScreen extends ConsumerStatefulWidget {
  const WorkerProfileScreen({super.key, this.gate = false});
  final bool gate;
  @override
  ConsumerState<WorkerProfileScreen> createState() => _WorkerProfileState();
}

class _WorkerProfileState extends ConsumerState<WorkerProfileScreen> {
  final name = TextEditingController();
  final locality = TextEditingController();
  final pincode = TextEditingController();
  final radius = TextEditingController(text: '5');
  final skills = TextEditingController();
  final about = TextEditingController();
  final education = TextEditingController();
  final expectedPay = TextEditingController();
  List<String> categories = [];
  List<String> spoken = [];
  String experience = '';
  bool? twoWheeler;
  bool? smartphone;
  bool? licence;
  Set<String> availability = {};
  bool loaded = false;
  bool saving = false;
  String? error;
  late Future<Map<String, dynamic>?> future;

  @override
  void initState() {
    super.initState();
    future = _get(ref, '/api/v1/me/worker-profile');
  }

  @override
  void dispose() {
    for (final c in [name, locality, pincode, radius, skills, about, education, expectedPay]) {
      c.dispose();
    }
    super.dispose();
  }

  bool get _applyReady =>
      locality.text.trim().isNotEmpty &&
      RegExp(r'^[1-9][0-9]{5}$').hasMatch(pincode.text.trim()) &&
      categories.isNotEmpty &&
      spoken.isNotEmpty &&
      experience.isNotEmpty &&
      availability.isNotEmpty;

  Future<void> _save() async {
    if (widget.gate && !_applyReady) {
      setState(() => error = 'Add your area and pincode, 1–5 work types, '
          'a language, your experience level, and at least one free time.');
      return;
    }
    setState(() { saving = true; error = null; });
    try {
      await _put(ref, '/api/v1/me/availability', {'slots': _slotList(availability)});
      final pay = double.tryParse(expectedPay.text.trim());
      final saved = await _put(ref, '/api/v1/me/worker-profile', {
        if (name.text.trim().isNotEmpty) 'display_name': name.text.trim(),
        'locality': locality.text.trim().isEmpty ? null : locality.text.trim(),
        'pincode': pincode.text.trim().isEmpty ? null : pincode.text.trim(),
        'travel_radius_km': int.tryParse(radius.text.trim()) ?? 5,
        'categories': categories,
        'languages': spoken,
        'skills': skills.text.split(',').map((s) => s.trim())
            .where((s) => s.isNotEmpty).take(10).toList(),
        'experience_level': experience.isEmpty ? null : experience,
        'about': about.text.trim().isEmpty ? null : about.text.trim(),
        'education': education.text.trim().isEmpty ? null : education.text.trim(),
        'expected_daily_pay_paise': pay == null ? null : (pay * 100).round(),
        'has_two_wheeler': twoWheeler,
        'has_smartphone': smartphone,
        'has_driving_licence': categories.contains('driving') ? licence : null,
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(saved?['apply_ready'] == true
                ? 'Profile saved. You can apply to jobs now.'
                : 'Profile saved.')));
        context.pop(saved?['apply_ready'] == true);
      }
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
            title: Text(widget.gate ? 'Before you apply' : 'Your worker profile')),
        body: FutureBuilder<Map<String, dynamic>?>(
          future: future,
          builder: (context, snap) {
            if (snap.connectionState == ConnectionState.waiting && !loaded) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snap.hasError && !loaded) {
              return ListView(padding: const EdgeInsets.all(16), children: [
                _errorBox(context, snap.error!, () => setState(() {
                      future = _get(ref, '/api/v1/me/worker-profile');
                    })),
              ]);
            }
            if (!loaded) {
              loaded = true;
              final p = snap.data;
              name.text = p?['display_name'] as String? ?? '';
              locality.text = p?['locality'] as String? ?? '';
              pincode.text = p?['pincode'] as String? ?? '';
              radius.text = '${p?['travel_radius_km'] ?? 5}';
              categories = _strings(p?['categories']);
              spoken = _strings(p?['languages']);
              skills.text = _strings(p?['skills']).join(', ');
              experience = p?['experience_level'] as String? ?? '';
              about.text = p?['about'] as String? ?? '';
              education.text = p?['education'] as String? ?? '';
              final pay = p?['expected_daily_pay_paise'];
              expectedPay.text = pay is num ? '${pay ~/ 100}' : '';
              twoWheeler = p?['has_two_wheeler'] as bool?;
              smartphone = p?['has_smartphone'] as bool?;
              licence = p?['has_driving_licence'] as bool?;
              availability = _slotSet(p?['availability']);
            }
            return ListView(padding: const EdgeInsets.all(16), children: [
              const Text('Employers see your first name, area and work details '
                  'only. Your phone number is shared only after a hire is confirmed.'),
              const SizedBox(height: 8),
              PhotoEditor(
                kind: 'worker',
                photoUrl: snap.data?['photo_url'] as String?,
                name: name.text,
                hint: 'Photo is optional and never needed to apply. Only '
                    'employers you apply to can see it. Location data is '
                    'removed from the photo.',
              ),
              const SizedBox(height: 16),
              TextField(controller: name,
                  decoration: const InputDecoration(labelText: 'Your name')),
              const SizedBox(height: 16),
              const Text('Your area',
                  style: TextStyle(fontWeight: FontWeight.w600)),
              const SizedBox(height: 8),
              TextField(controller: locality,
                  decoration: const InputDecoration(labelText: 'Locality')),
              const SizedBox(height: 12),
              TextField(controller: pincode, keyboardType: TextInputType.number,
                  maxLength: 6,
                  decoration: const InputDecoration(labelText: 'Pincode')),
              TextField(controller: radius, keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                      labelText: 'How far can you travel? (km)')),
              const SizedBox(height: 16),
              const Text('Work you want (choose 1–5)'),
              const SizedBox(height: 8),
              _chips(workCategories, categories,
                  (v) => setState(() => categories = v), max: 5),
              const SizedBox(height: 16),
              const Text('Languages you speak'),
              const SizedBox(height: 8),
              _chips(languages, spoken, (v) => setState(() => spoken = v)),
              const SizedBox(height: 16),
              DropdownButtonFormField<String>(
                initialValue: experience,
                decoration: const InputDecoration(labelText: 'Experience'),
                items: const [
                  DropdownMenuItem(value: '', child: Text('Choose one')),
                  DropdownMenuItem(value: 'new', child: Text('New to this work')),
                  DropdownMenuItem(value: 'some', child: Text('Some experience')),
                  DropdownMenuItem(value: 'experienced', child: Text('Experienced')),
                ],
                onChanged: (v) => setState(() => experience = v ?? ''),
              ),
              const SizedBox(height: 12),
              TextField(controller: skills,
                  decoration: const InputDecoration(
                      labelText: 'Skills (optional, separated by commas)')),
              const SizedBox(height: 12),
              TextField(controller: about, maxLength: 160, maxLines: 3,
                  decoration: const InputDecoration(
                      labelText: 'About you (optional, 160 characters)')),
              TextField(controller: education,
                  decoration: const InputDecoration(labelText: 'Education (optional)')),
              const SizedBox(height: 12),
              TextField(controller: expectedPay,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                      labelText: 'Expected daily pay ₹ (optional)')),
              const SizedBox(height: 12),
              _yesNo('Do you have a two-wheeler?', twoWheeler,
                  (v) => setState(() => twoWheeler = v)),
              const SizedBox(height: 12),
              _yesNo('Do you have a smartphone?', smartphone,
                  (v) => setState(() => smartphone = v)),
              if (categories.contains('driving')) ...[
                const SizedBox(height: 12),
                _yesNo('Do you have a driving licence?', licence,
                    (v) => setState(() => licence = v)),
              ],
              const SizedBox(height: 20),
              AvailabilityGrid(
                  selected: availability,
                  onChanged: (v) => setState(() => availability = v)),
              if (error != null) ...[
                const SizedBox(height: 12),
                Text(error!,
                    style: TextStyle(color: Theme.of(context).colorScheme.error)),
              ],
              const SizedBox(height: 16),
              FilledButton(
                onPressed: saving ? null : _save,
                child: Text(saving
                    ? 'Saving…'
                    : widget.gate ? 'Save and continue' : 'Save profile'),
              ),
            ]);
          },
        ),
      );
}

/// Employer profile. With [gate], this is the post gate sheet:
/// it pops true only when the profile is post-ready.
class EmployerProfileScreen extends ConsumerStatefulWidget {
  const EmployerProfileScreen({super.key, this.gate = false});
  final bool gate;
  @override
  ConsumerState<EmployerProfileScreen> createState() => _EmployerProfileState();
}

class _EmployerProfileState extends ConsumerState<EmployerProfileScreen> {
  final publicName = TextEditingController();
  final businessCategory = TextEditingController();
  final locality = TextEditingController();
  final contactPerson = TextEditingController();
  final about = TextEditingController();
  String employerType = '';
  bool safety = false;
  bool loaded = false;
  bool saving = false;
  String? error;
  late Future<Map<String, dynamic>?> future;

  @override
  void initState() {
    super.initState();
    future = _get(ref, '/api/v1/me/employer-profile');
  }

  @override
  void dispose() {
    for (final c in [publicName, businessCategory, locality, contactPerson, about]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (widget.gate &&
        !(employerType.isNotEmpty &&
            publicName.text.trim().isNotEmpty &&
            locality.text.trim().isNotEmpty &&
            safety)) {
      setState(() => error = 'Add who is hiring, a public name, your locality, '
          'and accept the safety declaration.');
      return;
    }
    setState(() { saving = true; error = null; });
    try {
      String? text(TextEditingController c) =>
          c.text.trim().isEmpty ? null : c.text.trim();
      final saved = await _put(ref, '/api/v1/me/employer-profile', {
        'employer_type': employerType.isEmpty ? null : employerType,
        'public_name': text(publicName),
        'business_category': text(businessCategory),
        'locality': text(locality),
        'contact_person_name': text(contactPerson),
        'about': text(about),
        'safety_declaration': safety,
      });
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text(saved?['post_ready'] == true
                ? 'Employer profile saved. You can post jobs now.'
                : 'Saved as a draft.')));
        context.pop(saved?['post_ready'] == true);
      }
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
            title: Text(widget.gate ? 'Before you post' : 'Your employer profile')),
        body: FutureBuilder<Map<String, dynamic>?>(
          future: future,
          builder: (context, snap) {
            if (snap.connectionState == ConnectionState.waiting && !loaded) {
              return const Center(child: CircularProgressIndicator());
            }
            if (!loaded) {
              loaded = true;
              final p = snap.data;
              employerType = p?['employer_type'] as String? ?? '';
              publicName.text = p?['public_name'] as String? ?? '';
              businessCategory.text = p?['business_category'] as String? ?? '';
              locality.text = p?['locality'] as String? ?? '';
              contactPerson.text = p?['contact_person_name'] as String? ?? '';
              about.text = p?['about'] as String? ?? '';
              safety = p?['safety_declaration'] == true;
            }
            return ListView(padding: const EdgeInsets.all(16), children: [
              const Text('Workers see your public name and locality. '
                  'Your phone number is shared only after a hire is confirmed.'),
              const SizedBox(height: 12),
              PhotoEditor(
                kind: 'employer',
                photoUrl: snap.data?['photo_url'] as String?,
                name: publicName.text,
                hint: 'Optional shop or premises photo. Workers can see it '
                    'on your public profile. Location data is removed.',
              ),
              const SizedBox(height: 16),
              DropdownButtonFormField<String>(
                initialValue: employerType,
                decoration: const InputDecoration(labelText: 'Who is hiring?'),
                items: const [
                  DropdownMenuItem(value: '', child: Text('Choose one')),
                  DropdownMenuItem(value: 'individual', child: Text('Individual')),
                  DropdownMenuItem(value: 'household', child: Text('Household')),
                  DropdownMenuItem(value: 'business', child: Text('Business')),
                  DropdownMenuItem(value: 'event', child: Text('Event')),
                ],
                onChanged: (v) => setState(() => employerType = v ?? ''),
              ),
              const SizedBox(height: 12),
              TextField(controller: publicName,
                  decoration: const InputDecoration(
                      labelText: 'Public name workers will see')),
              if (employerType == 'business' || employerType == 'event') ...[
                const SizedBox(height: 12),
                TextField(controller: businessCategory,
                    decoration: const InputDecoration(
                        labelText: 'Business category',
                        hintText: 'Grocery, cafe, wedding…')),
              ],
              const SizedBox(height: 12),
              TextField(controller: locality,
                  decoration: const InputDecoration(labelText: 'Locality')),
              const SizedBox(height: 12),
              TextField(controller: contactPerson,
                  decoration: const InputDecoration(labelText: 'Contact person')),
              const SizedBox(height: 12),
              TextField(controller: about, maxLength: 300, maxLines: 3,
                  decoration: const InputDecoration(labelText: 'About (optional)')),
              CheckboxListTile(
                value: safety,
                onChanged: (v) => setState(() => safety = v ?? false),
                title: const Text('I will provide a safe workplace, clear '
                    'timings and the agreed pay, and I will not ask workers '
                    'for money or original documents.'),
                controlAffinity: ListTileControlAffinity.leading,
                contentPadding: EdgeInsets.zero,
              ),
              if (error != null)
                Text(error!,
                    style: TextStyle(color: Theme.of(context).colorScheme.error)),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: saving ? null : _save,
                child: Text(saving
                    ? 'Saving…'
                    : widget.gate ? 'Save and continue' : 'Save employer profile'),
              ),
            ]);
          },
        ),
      );
}

/// Report / block actions for another person.
class ReportBlock extends ConsumerStatefulWidget {
  const ReportBlock({super.key, this.userId, this.applicationId, this.name});
  final String? userId;
  final String? applicationId;
  final String? name;
  @override
  ConsumerState<ReportBlock> createState() => _ReportBlockState();
}

class _ReportBlockState extends ConsumerState<ReportBlock> {
  bool open = false;
  bool busy = false;
  String reason = 'safety';
  String? notice;
  final details = TextEditingController();

  @override
  void dispose() {
    details.dispose();
    super.dispose();
  }

  Future<void> _act(Future<void> Function() run, String done) async {
    setState(() { busy = true; notice = null; });
    try {
      await run();
      if (mounted) setState(() => notice = done);
    } catch (e) {
      if (mounted) setState(() => notice = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          OutlinedButton.icon(
            icon: const Icon(Icons.flag_outlined),
            label: Text('Report or block${widget.name == null ? '' : ' ${widget.name}'}'),
            onPressed: () => setState(() => open = !open),
          ),
          if (notice != null) ...[
            const SizedBox(height: 8),
            Text(notice!),
          ],
          if (open) ...[
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: reason,
              decoration: const InputDecoration(labelText: 'Reason'),
              items: const [
                DropdownMenuItem(value: 'safety', child: Text('Safety concern')),
                DropdownMenuItem(value: 'fraud', child: Text('Fraud or asked for money')),
                DropdownMenuItem(value: 'harassment', child: Text('Harassment')),
                DropdownMenuItem(value: 'spam', child: Text('Spam')),
                DropdownMenuItem(value: 'wrong_details', child: Text('Wrong details')),
                DropdownMenuItem(value: 'other', child: Text('Other')),
              ],
              onChanged: (v) => setState(() => reason = v ?? reason),
            ),
            const SizedBox(height: 12),
            TextField(controller: details, maxLength: 500, maxLines: 3,
                decoration: const InputDecoration(labelText: 'Details (optional)')),
            const SizedBox(height: 12),
            Row(children: [
              FilledButton(
                onPressed: busy
                    ? null
                    : () => _act(
                          () async {
                            await ref.read(sessionProvider.notifier).postAuthed(
                                '/api/v1/reports',
                                data: {
                                  if (widget.userId != null)
                                    'reported_user_id': widget.userId,
                                  if (widget.applicationId != null)
                                    'application_id': widget.applicationId,
                                  'reason': reason,
                                  if (details.text.trim().isNotEmpty)
                                    'details': details.text.trim(),
                                });
                          },
                          'Report sent. Our team will review it.',
                        ),
                child: const Text('Send report'),
              ),
              const SizedBox(width: 12),
              if (widget.userId != null)
                OutlinedButton(
                  onPressed: busy
                      ? null
                      : () => _act(
                            () async {
                              await ref.read(sessionProvider.notifier)
                                  .postAuthed('/api/v1/blocks/${widget.userId}');
                            },
                            'Blocked. You will not see each other in hiring flows.',
                          ),
                  child: const Text('Block'),
                ),
            ]),
          ],
        ],
      );
}

String _availabilityText(Object? value) {
  final selected = _slotSet(value);
  if (selected.isEmpty) return 'Not shared yet';
  return [
    for (var weekday = 0; weekday < 7; weekday++)
      if (slots.keys.any((s) => selected.contains('$weekday:$s')))
        '${days[weekday]}: ${slots.entries.where((e) => selected.contains('$weekday:${e.key}')).map((e) => e.value).join(', ')}'
  ].join(' · ');
}

/// Employer view of an applicant: first name and locality only, no phone.
class PublicWorkerProfileScreen extends ConsumerWidget {
  const PublicWorkerProfileScreen({super.key, required this.applicationId});
  final String applicationId;

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: const Text('Applicant profile')),
        body: FutureBuilder<Map<String, dynamic>?>(
          future: _get(ref, '/api/v1/applications/$applicationId/worker-profile'),
          builder: (context, snap) {
            if (snap.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snap.hasError) {
              return ListView(padding: const EdgeInsets.all(16), children: [
                _errorBox(context, snap.error!, () {}),
              ]);
            }
            final p = snap.data ?? {};
            final badges = p['badges'] is Map ? p['badges'] as Map : {};
            return ListView(padding: const EdgeInsets.all(16), children: [
              PhotoAvatar(photoUrl: p['photo_url'] as String?,
                  name: p['first_name'] as String?, radius: 36),
              const SizedBox(height: 12),
              Text(
                '${p['first_name'] ?? 'Worker'}'
                '${p['locality'] == null ? '' : ' · ${p['locality']}'}',
                style: Theme.of(context).textTheme.headlineSmall,
              ),
              const SizedBox(height: 8),
              const Text('Phone number is shared only after a hire is confirmed.'),
              if (p['about'] != null) ...[
                const SizedBox(height: 12),
                Text('${p['about']}'),
              ],
              const SizedBox(height: 12),
              Text('Work: ${_strings(p['categories']).map((c) => workCategories[c] ?? c).join(', ')}'),
              Text('Languages: ${_strings(p['languages']).map((l) => languages[l] ?? l).join(', ')}'),
              Text('Experience: ${p['experience_level'] ?? '—'}'
                  '${p['education'] == null ? '' : ' · ${p['education']}'}'),
              if (_strings(p['skills']).isNotEmpty)
                Text('Skills: ${_strings(p['skills']).join(', ')}'),
              Text('Can travel up to ${p['travel_radius_km'] ?? 5} km'
                  '${p['expected_daily_pay_paise'] is num ? ' · expects about ₹${(p['expected_daily_pay_paise'] as num) ~/ 100} / day' : ''}'),
              Text('Free: ${_availabilityText(p['availability'])}'),
              if (badges['two_wheeler'] == true) const Text('Has two-wheeler'),
              if (badges['driving_licence'] == true)
                const Text('Driving licence'),
              Text((p['rating_count'] as num? ?? 0) > 0
                  ? 'Rated ${p['rating_avg']} from ${p['rating_count']} jobs'
                  : 'No ratings yet'),
              const SizedBox(height: 20),
              ReportBlock(
                userId: p['user_id'] as String?,
                applicationId: applicationId,
                name: p['first_name'] as String?,
              ),
            ]);
          },
        ),
      );
}

/// Worker view of an employer: public name and locality, no phone.
class PublicEmployerProfileScreen extends ConsumerWidget {
  const PublicEmployerProfileScreen({super.key, required this.employerId});
  final String employerId;

  @override
  Widget build(BuildContext context, WidgetRef ref) => Scaffold(
        appBar: AppBar(title: const Text('Employer profile')),
        body: FutureBuilder<Map<String, dynamic>?>(
          future: _get(ref, '/api/v1/employers/$employerId'),
          builder: (context, snap) {
            if (snap.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snap.hasError) {
              return ListView(padding: const EdgeInsets.all(16), children: [
                _errorBox(context, snap.error!, () {}),
              ]);
            }
            final p = snap.data ?? {};
            const types = {
              'individual': 'Individual', 'household': 'Household',
              'business': 'Business', 'event': 'Event',
            };
            return ListView(padding: const EdgeInsets.all(16), children: [
              PhotoAvatar(photoUrl: p['photo_url'] as String?,
                  name: p['public_name'] as String?, radius: 36),
              const SizedBox(height: 12),
              Text(
                '${p['public_name'] ?? 'Employer'}'
                '${p['locality'] == null ? '' : ' · ${p['locality']}'}',
                style: Theme.of(context).textTheme.headlineSmall,
              ),
              const SizedBox(height: 8),
              Text('${types[p['employer_type']] ?? ''}'
                  '${p['business_category'] == null ? '' : ' · ${p['business_category']}'}'),
              if (p['about'] != null) ...[
                const SizedBox(height: 12),
                Text('${p['about']}'),
              ],
              if (p['contact_first_name'] != null)
                Text('Contact: ${p['contact_first_name']}'),
              const SizedBox(height: 12),
              Text(p['safety_declared'] == true
                  ? 'Safety declaration accepted: safe workplace, clear '
                      'timings, agreed pay.'
                  : 'Safety declaration not completed yet.'),
              const Text('Phone number is shared only after a hire is confirmed.'),
              Text((p['rating_count'] as num? ?? 0) > 0
                  ? 'Rated ${p['rating_avg']} from ${p['rating_count']} jobs'
                  : 'No ratings yet'),
              const SizedBox(height: 20),
              ReportBlock(
                userId: p['user_id'] as String? ?? employerId,
                name: p['public_name'] as String?,
              ),
            ]);
          },
        ),
      );
}

/// My profile hub: quick start, worker, employer, availability, blocks.
class MyProfileScreen extends ConsumerStatefulWidget {
  const MyProfileScreen({super.key});
  @override
  ConsumerState<MyProfileScreen> createState() => _MyProfileState();
}

class _MyProfileState extends ConsumerState<MyProfileScreen> {
  late Future<List<dynamic>> blocks;

  Future<List<dynamic>> _loadBlocks() async {
    final res = await ref
        .read(sessionProvider.notifier)
        .getAuthed<Map<String, dynamic>>('/api/v1/me/blocks');
    final data = res.data?['data'];
    return data is List ? data : [];
  }

  @override
  void initState() {
    super.initState();
    blocks = _loadBlocks();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('My profile')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          Card(
            child: Column(children: [
              ListTile(
                leading: const Icon(Icons.bolt_outlined),
                title: const Text('Quick start'),
                subtitle: const Text('Name, intent, language, area'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.push('/quick-start'),
              ),
              ListTile(
                leading: const Icon(Icons.person_outline),
                title: const Text('Worker profile'),
                subtitle: const Text('Area, work types, languages, experience'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.push('/worker-profile'),
              ),
              ListTile(
                leading: const Icon(Icons.schedule_outlined),
                title: const Text('Availability'),
                subtitle: const Text('Days and times you can work'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.push('/availability'),
              ),
              ListTile(
                leading: const Icon(Icons.storefront_outlined),
                title: const Text('Employer profile'),
                subtitle: const Text('Public name, locality, safety declaration'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.push('/employer-profile'),
              ),
            ]),
          ),
          const SizedBox(height: 16),
          const Text('Blocked people',
              style: TextStyle(fontWeight: FontWeight.w600)),
          FutureBuilder<List<dynamic>>(
            future: blocks,
            builder: (context, snap) {
              if (snap.connectionState == ConnectionState.waiting) {
                return const Padding(
                  padding: EdgeInsets.all(16),
                  child: LinearProgressIndicator(),
                );
              }
              final list = snap.data ?? [];
              if (list.isEmpty) {
                return const Padding(
                  padding: EdgeInsets.symmetric(vertical: 8),
                  child: Text('You have not blocked anyone.'),
                );
              }
              return Column(children: [
                for (final entry in list)
                  ListTile(
                    title: Text('${(entry as Map)['first_name'] ?? 'Blocked person'}'),
                    trailing: TextButton(
                      onPressed: () async {
                        await ref.read(sessionProvider.notifier)
                            .deleteAuthed('/api/v1/blocks/${entry['user_id']}');
                        if (mounted) {
                          setState(() => blocks = _loadBlocks());
                        }
                      },
                      child: const Text('Unblock'),
                    ),
                  ),
              ]);
            },
          ),
          const SizedBox(height: 16),
          const Text('We never ask for government ID numbers, caste, '
              'religion, marital status or your full home address. '
              'Photo is optional and never needed to apply; photo upload '
              'is coming soon.'),
        ]),
      );
}
