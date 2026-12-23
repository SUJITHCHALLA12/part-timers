import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

/// Stub employer jobs list. Wire to GET /api/jobs (own jobs).
class MyJobsScreen extends StatelessWidget {
  const MyJobsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My jobs')),
      body: ListView(children: [
        ListTile(title: const Text('Sample posted job (stub)'), subtitle: const Text('Tap to view applicants'), onTap: () => context.go('/my-jobs/1/applicants')),
      ]),
      floatingActionButton: FloatingActionButton(onPressed: () => context.go('/post-job'), child: const Icon(Icons.add)),
    );
  }
}
