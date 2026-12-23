import 'package:flutter/material.dart';

/// Stub job detail. Wire to GET /api/jobs/:id and POST /api/applications.
class JobDetailScreen extends StatelessWidget {
  const JobDetailScreen({super.key, required this.jobId});
  final String jobId;
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Job details')),
      body: Center(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        Text('Job $jobId (stub)'),
        const SizedBox(height: 16),
        ElevatedButton(onPressed: () {}, child: const Text('Apply')),
      ])),
    );
  }
}
