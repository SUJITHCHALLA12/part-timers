import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _phone = TextEditingController();
  bool _employer = false;

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(24, 20, 24, 32), children: [
          Row(children: [
            Container(width: 42, height: 42, decoration: BoxDecoration(color: theme.colorScheme.primary, borderRadius: BorderRadius.circular(14)), child: const Icon(Icons.near_me, color: Colors.white)),
            const SizedBox(width: 11),
            Text('part-timers', style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800, letterSpacing: -.6)),
          ]),
          const SizedBox(height: 38),
          Container(
            padding: const EdgeInsets.all(22),
            decoration: BoxDecoration(color: theme.colorScheme.primaryContainer.withOpacity(.6), borderRadius: BorderRadius.circular(24)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [Icon(Icons.location_on, size: 17, color: theme.colorScheme.primary), const SizedBox(width: 5), Text('LOCAL WORK, MADE SIMPLE', style: theme.textTheme.labelMedium?.copyWith(color: theme.colorScheme.primary, fontWeight: FontWeight.w800, letterSpacing: .7))]),
              const SizedBox(height: 14),
              Text(_employer ? 'Find a helping hand nearby.' : 'Find work close to home.', style: theme.textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800, height: 1.08, letterSpacing: -1)),
              const SizedBox(height: 10),
              Text(_employer ? 'Post a local shift and connect with people who can get there.' : 'Browse flexible shifts around you, from café help to delivery.', style: theme.textTheme.bodyMedium?.copyWith(height: 1.45)),
              const SizedBox(height: 20),
              Wrap(spacing: 8, runSpacing: 8, children: const [_Benefit(icon: Icons.near_me_outlined, text: 'Nearby first'), _Benefit(icon: Icons.schedule, text: 'Flexible shifts')]),
            ]),
          ),
          const SizedBox(height: 28),
          Text('Welcome back', style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
          const SizedBox(height: 5),
          Text('Choose how you’re using Part-Timers today.', style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
          const SizedBox(height: 18),
          SegmentedButton<bool>(
            segments: const [ButtonSegment(value: false, icon: Icon(Icons.work_outline), label: Text('Find work')), ButtonSegment(value: true, icon: Icon(Icons.storefront_outlined), label: Text('Hire locally'))],
            selected: {_employer}, onSelectionChanged: (selection) => setState(() => _employer = selection.first),
          ),
          const SizedBox(height: 22),
          Text('Mobile number', style: theme.textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          TextField(controller: _phone, keyboardType: TextInputType.phone, textInputAction: TextInputAction.done, decoration: const InputDecoration(prefixText: '+91  ', hintText: '98765 43210', border: OutlineInputBorder(), prefixIcon: Icon(Icons.phone_iphone))),
          const SizedBox(height: 14),
          FilledButton.icon(onPressed: () => context.go('/otp'), icon: const Icon(Icons.arrow_forward), label: const Text('Continue with phone'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52))),
          const SizedBox(height: 12),
          Center(child: TextButton(onPressed: () => context.go('/register'), child: const Text('New here? Create an account'))),
          const SizedBox(height: 5),
          Center(child: Text('By continuing, you agree to our Terms and Privacy Policy.', textAlign: TextAlign.center, style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant))),
        ]),
      ),
    );
  }
}

class _Benefit extends StatelessWidget {
  const _Benefit({required this.icon, required this.text});
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) => Chip(avatar: Icon(icon, size: 16), label: Text(text), visualDensity: VisualDensity.compact);
}
