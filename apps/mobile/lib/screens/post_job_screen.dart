import 'package:flutter/material.dart';
import '../data/job_repository.dart';
import 'jobs_screen.dart' show categories;
import 'login_screen.dart';

class PostJobScreen extends StatefulWidget {
  const PostJobScreen({super.key});
  @override
  State<PostJobScreen> createState() => _PostJobScreenState();
}

class _PostJobScreenState extends State<PostJobScreen> {
  final fields = {for (final k in ['title', 'pay', 'when', 'place', 'desc']) k: TextEditingController()};
  var category = categories[1], busy = false;

  @override
  void dispose() {
    for (final c in fields.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> submit() async {
    if (!useMock && !await ensureLoggedIn(context)) return;
    if (!mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    setState(() => busy = true);
    try {
      await postJob({'cat': category, for (final e in fields.entries) e.key: e.value.text.trim()});
      messenger.showSnackBar(const SnackBar(content: Text('Job posted')));
      if (mounted) Navigator.pop(context);
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e')));
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Post a job')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          DropdownButtonFormField<String>(
            initialValue: category,
            items: [for (final c in categories.skip(1)) DropdownMenuItem(value: c, child: Text(c))],
            onChanged: (v) => category = v!,
          ),
          for (final e in {'title': 'Job title', 'pay': 'Pay (₹)', 'when': 'When', 'place': 'Place', 'desc': 'Details'}.entries)
            Padding(padding: const EdgeInsets.only(top: 12), child: TextField(controller: fields[e.key], decoration: InputDecoration(labelText: e.value))),
          const SizedBox(height: 16),
          FilledButton(onPressed: busy ? null : submit, child: const Text('Publish job')),
        ]),
      );
}
