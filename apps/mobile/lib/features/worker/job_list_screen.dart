import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

/// Stub worker job list. Wire to GET /api/jobs.
class JobListScreen extends StatelessWidget {
  const JobListScreen({super.key});
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Jobs'), actions: [IconButton(icon: const Icon(Icons.person), onPressed: () => context.go('/profile'))]),
      body: ListView(children: [
        ListTile(title: const Text('Sample part-time job (stub)'), subtitle: const Text('Tap to view details'), onTap: () => context.go('/jobs/1')),
      ]),
      bottomNavigationBar: BottomNavigationBar(currentIndex: 0, onTap: (i) { if (i == 1) context.go('/applications'); }, items: const [BottomNavigationBarItem(icon: Icon(Icons.work), label: 'Jobs'), BottomNavigationBarItem(icon: Icon(Icons.assignment), label: 'Applications')]),
    );
  }
}
