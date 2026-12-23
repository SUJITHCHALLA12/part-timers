import 'package:flutter/material.dart';

/// Stub worker applications list. Wire to GET /api/applications.
class MyApplicationsScreen extends StatelessWidget {
  const MyApplicationsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My applications')),
      body: const Center(child: Text('No applications yet (stub)')),
    );
  }
}
