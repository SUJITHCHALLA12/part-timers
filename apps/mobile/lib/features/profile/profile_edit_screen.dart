import 'package:flutter/material.dart';

class ProfileEditScreen extends StatefulWidget {
  const ProfileEditScreen({super.key});
  @override
  State<ProfileEditScreen> createState() => _ProfileEditScreenState();
}

class _ProfileEditScreenState extends State<ProfileEditScreen> {
  final _skills = <String>{'Customer service', 'Food prep'};
  final _days = <String>{'Weekdays', 'Weekends'};
  double _radius = 10;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Edit profile'), actions: [TextButton(onPressed: () => ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Profile saving will be enabled when accounts are connected.'))), child: const Text('Save'))]),
    body: ListView(padding: const EdgeInsets.fromLTRB(18, 6, 18, 24), children: [
      Center(child: Stack(children: [const CircleAvatar(radius: 42, child: Icon(Icons.person_outline, size: 42)), Positioned(right: 0, bottom: 0, child: CircleAvatar(radius: 15, child: IconButton(padding: EdgeInsets.zero, iconSize: 16, onPressed: () => _notice(context, 'Photo upload'), icon: const Icon(Icons.camera_alt))))])),
      const SizedBox(height: 18),
      const _Label('Display name'), const TextField(textCapitalization: TextCapitalization.words, decoration: InputDecoration(hintText: 'Your name', border: OutlineInputBorder())),
      const SizedBox(height: 13), const _Label('Headline'), const TextField(maxLength: 70, decoration: InputDecoration(hintText: 'e.g. Reliable café and customer service helper', border: OutlineInputBorder())),
      const SizedBox(height: 3), const _Label('About you'), const TextField(maxLines: 4, maxLength: 400, decoration: InputDecoration(hintText: 'What work do you enjoy? What experience or strengths would you bring?', alignLabelWithHint: true, border: OutlineInputBorder())),
      const SizedBox(height: 13), const _Label('Skills'), Text('Choose skills employers can use to find you.', style: Theme.of(context).textTheme.bodySmall), const SizedBox(height: 5),
      Wrap(spacing: 7, children: ['Customer service', 'Food prep', 'Delivery', 'Cleaning', 'Stocking', 'Event support', 'Driving', 'Tutoring'].map((skill) => FilterChip(label: Text(skill), selected: _skills.contains(skill), onSelected: (selected) => setState(() => selected ? _skills.add(skill) : _skills.remove(skill)))).toList()),
      const SizedBox(height: 10), const _Label('Experience'), const TextField(decoration: InputDecoration(hintText: 'Role or type of work', border: OutlineInputBorder())), const SizedBox(height: 8), const TextField(decoration: InputDecoration(hintText: 'Business or area · Optional', border: OutlineInputBorder())),
      const SizedBox(height: 18), const _Label('Available days'), Wrap(spacing: 8, children: ['Weekdays', 'Evenings', 'Weekends'].map((day) => FilterChip(label: Text(day), selected: _days.contains(day), onSelected: (selected) => setState(() => selected ? _days.add(day) : _days.remove(day)))).toList()),
      const SizedBox(height: 12), const _Label('How far can you travel?'), Text('${_radius.round()} km', style: Theme.of(context).textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w700)), Slider(value: _radius, min: 1, max: 50, divisions: 49, label: '${_radius.round()} km', onChanged: (value) => setState(() => _radius = value)),
      const Text('Your profile helps match you with in-person work nearby. We use your location for job search, not to keep a location trail.'),
    ]),
  );

  static void _notice(BuildContext context, String item) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$item will be available when profile updates are connected.')));
}

class _Label extends StatelessWidget {
  const _Label(this.value);
  final String value;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(bottom: 7), child: Text(value, style: Theme.of(context).textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w700)));
}
