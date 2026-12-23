import 'package:flutter/material.dart';

/// Stub employer post-job screen. Wire to POST /api/jobs.
class PostJobScreen extends StatelessWidget {
  const PostJobScreen({super.key});
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Post a job')),
      body: Center(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        const Text('Post a part-time job (stub)'),
        const SizedBox(height: 16),
        ElevatedButton(onPressed: () {}, child: const Text('Publish')),
      ])),
    );
  }
}
