import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

/// Stub OTP verification screen. Wire to the existing OTP endpoints.
class OtpScreen extends StatelessWidget {
  const OtpScreen({super.key});
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Verify OTP')),
      body: Center(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        const Text('Enter the OTP sent to you (stub)'),
        const SizedBox(height: 16),
        ElevatedButton(onPressed: () => context.go('/jobs'), child: const Text('Verify')),
      ])),
    );
  }
}
