import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

class OtpScreen extends StatefulWidget {
  const OtpScreen({super.key});
  @override
  State<OtpScreen> createState() => _OtpScreenState();
}

class _OtpScreenState extends State<OtpScreen> {
  final _code = TextEditingController();
  @override
  void dispose() { _code.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Verify your number')),
    body: ListView(padding: const EdgeInsets.fromLTRB(24, 24, 24, 24), children: [
      Container(width: 64, height: 64, decoration: BoxDecoration(color: Theme.of(context).colorScheme.primaryContainer, borderRadius: BorderRadius.circular(20)), child: Icon(Icons.sms_outlined, size: 31, color: Theme.of(context).colorScheme.primary)),
      const SizedBox(height: 24), Text('Enter the 6-digit code', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
      const SizedBox(height: 7), const Text('We sent a one-time code to your mobile number ending in ••••. It expires in 5 minutes.'),
      const SizedBox(height: 23),
      TextField(controller: _code, autofocus: true, keyboardType: TextInputType.number, textAlign: TextAlign.center, maxLength: 6, style: const TextStyle(fontSize: 24, letterSpacing: 12, fontWeight: FontWeight.w700), decoration: const InputDecoration(counterText: '', hintText: '••••••', border: OutlineInputBorder())),
      const SizedBox(height: 15), FilledButton(onPressed: () => context.go('/jobs'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)), child: const Text('Verify and continue')),
      const SizedBox(height: 8), Center(child: TextButton(onPressed: () => ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('A new code can be requested when OTP is connected.'))), child: const Text('Resend code'))),
      Center(child: TextButton.icon(onPressed: () => context.pop(), icon: const Icon(Icons.edit_outlined, size: 17), label: const Text('Change mobile number'))),
    ]),
  );
}
