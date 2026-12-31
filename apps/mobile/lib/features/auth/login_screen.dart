import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'session.dart';

abstract class _S {
  static const title = 'Sign in', phone = 'WhatsApp number', code = '6-digit code';
  static const send = 'Send code on WhatsApp', verify = 'Verify and continue';
  static const badPhone = 'Enter a 10-digit mobile number', badCode = 'Enter the 6-digit code';
  static const change = 'Change number', resend = 'Resend code';
  static const wait = 'Please wait. Slow networks can take a few seconds.';
}

/// Pops with true on success so the caller can resume what the user was doing.
class OtpLoginScreen extends ConsumerStatefulWidget {
  const OtpLoginScreen({super.key});
  @override
  ConsumerState<OtpLoginScreen> createState() => _State();
}

class _State extends ConsumerState<OtpLoginScreen> {
  final phone = TextEditingController(), code = TextEditingController();
  String? sentTo, error;
  bool busy = false;
  int cooldown = 0;
  Timer? timer;

  @override
  void dispose() {
    timer?.cancel();
    phone.dispose();
    code.dispose();
    super.dispose();
  }

  Future<void> run(Future<void> Function() action) async {
    if (busy) return;
    setState(() { busy = true; error = null; });
    try {
      await action();
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    }
    if (mounted) setState(() => busy = false);
  }

  void _startCooldown(int seconds) {
    timer?.cancel();
    cooldown = seconds < 0 ? 0 : seconds;
    if (cooldown == 0) return;
    timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) { t.cancel(); return; }
      setState(() => cooldown = cooldown > 0 ? cooldown - 1 : 0);
      if (cooldown <= 0) t.cancel();
    });
  }

  Future<void> send() async {
    if (!RegExp(r'^[6-9]\d{9}$').hasMatch(phone.text)) {
      setState(() => error = _S.badPhone);
      return;
    }
    await run(() async {
      final number = '+91${phone.text}';
      final seconds = await ref.read(sessionProvider.notifier).requestOtp(number);
      if (!mounted) return;
      setState(() => sentTo = number);
      _startCooldown(seconds);
    });
  }

  Future<void> verify() async {
    if (code.text.length != 6) {
      setState(() => error = _S.badCode);
      return;
    }
    await run(() async {
      await ref.read(sessionProvider.notifier).verify(sentTo!, code.text);
      if (!mounted) return;
      // Deep-linked sign-in has nothing to pop to: go home instead.
      if (context.canPop()) {
        context.pop(true);
      } else {
        context.go('/');
      }
    });
  }

  void _backToPhone() => setState(() {
        sentTo = null;
        error = null;
        code.clear();
        timer?.cancel();
        cooldown = 0;
      });

  @override
  Widget build(BuildContext context) {
    final entering = sentTo == null;
    return PopScope(
      canPop: entering && !busy,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop || busy) return;
        // Code step: back returns to phone entry, not out of sign-in.
        _backToPhone();
      },
      child: Scaffold(
      appBar: AppBar(title: const Text(_S.title)),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (!entering) Text('Code sent to $sentTo'),
        const SizedBox(height: 12),
        TextField(
          key: ValueKey(entering),
          controller: entering ? phone : code,
          autofocus: true,
          keyboardType: TextInputType.number,
          textInputAction: TextInputAction.done,
          autofillHints: [entering ? AutofillHints.telephoneNumber : AutofillHints.oneTimeCode],
          inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(entering ? 10 : 6)],
          decoration: InputDecoration(labelText: entering ? _S.phone : _S.code, prefixText: entering ? '+91 ' : null, errorText: error),
          onChanged: (_) { if (error != null) setState(() => error = null); },
          onSubmitted: (_) => entering ? send() : verify(),
        ),
        const SizedBox(height: 16),
        FilledButton(
          onPressed: busy ? null : (entering ? send : verify),
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
          child: Text(entering ? _S.send : _S.verify),
        ),
        if (busy) ...const [SizedBox(height: 16), LinearProgressIndicator(), SizedBox(height: 8), Text(_S.wait)],
        if (!entering) ...[
          TextButton(
            onPressed: busy || cooldown > 0 ? null : send,
            child: Text(cooldown > 0 ? '${_S.resend} (${cooldown}s)' : _S.resend),
          ),
          TextButton(
            onPressed: busy ? null : _backToPhone,
            child: const Text(_S.change),
          ),
        ],
      ]),
      ),
    );
  }
}
