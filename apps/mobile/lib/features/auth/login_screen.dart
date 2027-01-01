import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../account/security.dart';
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
  const OtpLoginScreen({super.key, this.initialMode});
  final String? initialMode;
  @override
  ConsumerState<OtpLoginScreen> createState() => _State();
}

class _State extends ConsumerState<OtpLoginScreen> {
  final phone = TextEditingController(), code = TextEditingController();
  final mfaCode = TextEditingController();
  String? sentTo, error, mfaToken;
  String mode = 'worker';
  bool busy = false;
  int cooldown = 0;
  Timer? timer;

  @override
  void initState() {
    super.initState();
    if (widget.initialMode == 'client') mode = 'client';
  }

  @override
  void dispose() {
    timer?.cancel();
    phone.dispose();
    code.dispose();
    mfaCode.dispose();
    super.dispose();
  }

  Future<void> run(Future<void> Function() action) async {
    if (busy) return;
    setState(() { busy = true; error = null; });
    try {
      await action();
    } catch (e) {
      if (mounted) setState(() => error = passkeyErrorText(e));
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

  Future<void> _done() async {
    if (!mounted) return;
    final session = ref.read(sessionProvider.notifier);
    try {
      await session.ensureMode(mode);
      final onboarding = await session.fetchOnboarding();
      if (!mounted) return;
      if (onboarding['next_step'] != 'done') {
        context.go('/onboarding?as=$mode');
        return;
      }
    } catch (_) {
      // Never trap a signed-in user on a failed check.
      if (!mounted) return;
    }
    if (mode == 'client') {
      context.go('/client');
    } else if (context.canPop()) {
      context.pop(true);
    } else {
      context.go('/');
    }
  }

  // OTP and passkey sign-in both land here when two-step is on.
  Future<void> _finish(String? token) async {
    if (!mounted) return;
    if (token != null) {
      setState(() => mfaToken = token);
    } else {
      await _done();
    }
  }

  Future<void> verify() async {
    if (code.text.length != 6) {
      setState(() => error = _S.badCode);
      return;
    }
    await run(() async {
      await _finish(await ref.read(sessionProvider.notifier).verify(sentTo!, code.text));
    });
  }

  Future<void> passkey() => run(() async {
        await _finish(await signInWithPasskey(ref));
      });

  Future<void> verifyMfa() async {
    if (mfaCode.text.trim().length < 6) {
      setState(() => error =
          'Enter the 6-digit authenticator code, or a recovery code');
      return;
    }
    await run(() async {
      await ref
          .read(sessionProvider.notifier)
          .verifyTotp(mfaToken!, mfaCode.text.trim());
      await _done();
    });
  }

  void _backToPhone() => setState(() {
        sentTo = null;
        mfaToken = null;
        error = null;
        code.clear();
        mfaCode.clear();
        timer?.cancel();
        cooldown = 0;
      });

  @override
  Widget build(BuildContext context) {
    final entering = sentTo == null && mfaToken == null;
    final mfa = mfaToken != null;
    return PopScope(
      canPop: entering && !busy,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop || busy) return;
        // Code step: back returns to phone entry, not out of sign-in.
        _backToPhone();
      },
      child: Scaffold(
      appBar: AppBar(title: Text(mode == 'client' ? 'Log in as a client' : 'Log in as a worker')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (mfa)
          const Text('Two-step verification is on for this account. '
              'Enter the code from your authenticator app, or one '
              'recovery code. This step expires in 5 minutes.')
        else if (!entering)
          Text('Code sent to $sentTo'),
        const SizedBox(height: 12),
        TextField(
          key: ValueKey(mfa ? 'mfa' : entering),
          controller: mfa ? mfaCode : (entering ? phone : code),
          autofocus: true,
          keyboardType: mfa ? TextInputType.text : TextInputType.number,
          textInputAction: TextInputAction.done,
          autofillHints: [entering ? AutofillHints.telephoneNumber : AutofillHints.oneTimeCode],
          inputFormatters: mfa
              ? [LengthLimitingTextInputFormatter(20)]
              : [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(entering ? 10 : 6)],
          decoration: InputDecoration(
            labelText: mfa
                ? 'Authenticator or recovery code'
                : (entering ? _S.phone : _S.code),
            prefixText: entering ? '+91 ' : null,
            errorText: error,
          ),
          onChanged: (_) { if (error != null) setState(() => error = null); },
          onSubmitted: (_) => mfa ? verifyMfa() : (entering ? send() : verify()),
        ),
        const SizedBox(height: 16),
        FilledButton(
          onPressed: busy ? null : (mfa ? verifyMfa : (entering ? send : verify)),
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
          child: Text(mfa || !entering ? _S.verify : _S.send),
        ),
        if (entering) ...[
          const SizedBox(height: 12),
          const Center(child: Text('or')),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: busy ? null : passkey,
            style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(52)),
            icon: const Icon(Icons.key_outlined),
            label: const Text('Sign in with a passkey'),
          ),
          const SizedBox(height: 8),
          const Text('Uses your screen lock or fingerprint. No OTP needed.'),
          const SizedBox(height: 8),
          Center(
            child: TextButton(
              key: ValueKey(mode == 'worker' ? 'login-as-client' : 'login-as-worker'),
              onPressed: busy
                  ? null
                  : () => setState(
                      () => mode = mode == 'worker' ? 'client' : 'worker'),
              child: Text(mode == 'worker'
                  ? 'Log in as a client'
                  : 'Log in as a worker'),
            ),
          ),
        ],
        if (busy) ...const [SizedBox(height: 16), LinearProgressIndicator(), SizedBox(height: 8), Text(_S.wait)],
        if (mfa)
          TextButton(
            onPressed: busy ? null : _backToPhone,
            child: const Text('Start again'),
          )
        else if (!entering) ...[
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
