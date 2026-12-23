import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

/// Stub login screen. Wire to POST /api/auth/login in follow-up work.
class LoginScreen extends StatelessWidget {
  const LoginScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Login')),
      body: Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const Text('Part-Timers'),
            const SizedBox(height: 16),
            ElevatedButton(onPressed: () => context.go('/jobs'), child: const Text('Continue as worker (stub)')),
            TextButton(onPressed: () => context.go('/register'), child: const Text('Create account')),
          ],
        ),
      ),
    );
  }
}
