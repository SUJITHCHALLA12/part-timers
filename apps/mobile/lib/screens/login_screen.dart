import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../services/api_client.dart';

/// Returns true once logged in, so the caller can continue to what the user wanted.
Future<bool> ensureLoggedIn(BuildContext context) async {
  if (await api.token != null) return true;
  if (!context.mounted) return false;
  return await Navigator.push<bool>(context, MaterialPageRoute(builder: (_) => const LoginScreen())) ?? false;
}

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

enum _Step { phone, code, profile }

class _LoginScreenState extends State<LoginScreen> {
  final phone = TextEditingController(), code = TextEditingController(), name = TextEditingController(), area = TextEditingController();
  var step = _Step.phone;
  var busy = false, wait = 0;
  String? error, devOtp;
  Timer? timer;

  @override
  void dispose() {
    timer?.cancel();
    for (final c in [phone, code, name, area]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> run(Future<void> Function() task) async {
    setState(() { busy = true; error = null; });
    try {
      await task();
    } on ApiException catch (e) {
      error = e.message;
    } catch (_) {
      error = 'Could not connect. Check your internet and try again.';
    }
    if (mounted) setState(() => busy = false);
  }

  Future<void> sendCode() => run(() async {
        if (phone.text.length != 10) throw ApiException('Enter a 10-digit mobile number.');
        // API: POST /api/otp/send
        final data = await api.send('POST', '/api/otp/send', {'phone': phone.text});
        if (!mounted) return;
        devOtp = data['devOtp'] as String?;
        step = _Step.code;
        code.clear();
        wait = 30;
        timer?.cancel();
        timer = Timer.periodic(const Duration(seconds: 1), (t) {
          if (--wait <= 0) t.cancel();
          setState(() {});
        });
      });

  Future<void> submit() {
    if (step == _Step.phone) return sendCode();
    return run(() async {
      if (step == _Step.code) {
        // API: POST /api/otp/verify (wrong or expired codes return an error message)
        final data = await api.send('POST', '/api/otp/verify', {'phone': phone.text, 'code': code.text});
        await api.saveToken(data['token'] as String);
        if ((data['user']?['name'] ?? '').toString().isEmpty) {
          step = _Step.profile;
          return;
        }
      } else {
        if (name.text.trim().isEmpty) throw ApiException('Enter your name.');
        // API: PUT /api/me
        await api.send('PUT', '/api/me', {'name': name.text.trim(), 'area': area.text.trim()});
      }
      if (mounted) Navigator.pop(context, true);
    });
  }

  Widget field(TextEditingController c, String label, {int? digits}) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextField(
          key: ValueKey(label),
          controller: c,
          autofocus: true,
          maxLength: digits,
          keyboardType: digits == null ? TextInputType.text : TextInputType.number,
          inputFormatters: digits == null ? null : [FilteringTextInputFormatter.digitsOnly],
          autofillHints: digits == 6 ? const [AutofillHints.oneTimeCode] : null,
          decoration: InputDecoration(labelText: label),
          onSubmitted: (_) => busy ? null : submit(),
        ),
      );

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Login')),
        body: ListView(padding: const EdgeInsets.all(24), children: [
          Text('Part-Timers', style: Theme.of(context).textTheme.headlineMedium),
          const SizedBox(height: 16),
          if (step == _Step.phone) field(phone, 'Mobile number', digits: 10),
          if (step == _Step.code) ...[
            Text('Enter the code sent on WhatsApp to +91 ${phone.text}'),
            if (devOtp != null) Text('Dev code: $devOtp'),
            const SizedBox(height: 12),
            field(code, '6-digit code', digits: 6),
          ],
          if (step == _Step.profile) ...[field(name, 'Your name'), field(area, 'Area or city')],
          if (error != null) Semantics(liveRegion: true, child: Text(error!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
          const SizedBox(height: 12),
          FilledButton(onPressed: busy ? null : submit, child: Text(busy ? 'Please wait…' : step == _Step.phone ? 'Send code' : 'Continue')),
          if (step == _Step.code) ...[
            TextButton(onPressed: busy || wait > 0 ? null : sendCode, child: Text(wait > 0 ? 'Resend in ${wait}s' : 'Resend code')),
            TextButton(onPressed: busy ? null : () => setState(() { step = _Step.phone; error = null; }), child: const Text('Change number')),
          ],
        ]),
      );
}
