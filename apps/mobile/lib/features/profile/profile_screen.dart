import 'package:flutter/material.dart';

/// Stub profile screen. Wire to GET/PUT /api/profile.
class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: const Center(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        CircleAvatar(radius: 36, child: Icon(Icons.person, size: 36)),
        SizedBox(height: 16),
        Text('Your profile (stub)'),
      ])),
    );
  }
}
