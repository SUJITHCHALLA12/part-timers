import 'package:flutter/material.dart';

/// Stub applicants list for a posted job. Wire to GET /api/applications.
class ApplicantsScreen extends StatelessWidget {
  const ApplicantsScreen({super.key, required this.jobId});
  final String jobId;
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Applicants')),
      body: Center(child: Text('Applicants for job $jobId (stub)')),
    );
  }
}
