import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

/// Stub register screen (worker/employer). Wire to POST /api/auth/register.
class RegisterScreen extends StatelessWidget {
  const RegisterScreen({super.key});
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Register')),
      body: Center(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        const Text('Create your Part-Timers account (stub)'),
        const SizedBox(height: 16),
        ElevatedButton(onPressed: () => context.go('/otp'), child: const Text('Continue to OTP')),
      ])),
    );
  }
}
