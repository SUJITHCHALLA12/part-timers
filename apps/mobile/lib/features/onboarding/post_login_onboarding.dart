import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/session.dart';

/// Post-signup steps: profile details, Gmail verification, quick tour.
/// Resumes at the server's next_step so "finish later" is safe.
class PostLoginOnboardingScreen extends ConsumerStatefulWidget {
  const PostLoginOnboardingScreen({super.key, this.mode = 'worker'});
  final String mode;
  @override
  ConsumerState<PostLoginOnboardingScreen> createState() => _State();
}

class _State extends ConsumerState<PostLoginOnboardingScreen> {
  final first = TextEditingController();
  final last = TextEditingController();
  final qualification = TextEditingController();
  final currentRole = TextEditingController();
  final email = TextEditingController();
  final code = TextEditingController();
  DateTime? dob;
  String step = 'loading';
  String? error;
  bool busy = false;
  int cooldown = 0;
  int tourPage = 0;
  Timer? timer;

  bool get client => widget.mode == 'client';
  List<(String, String)> get tour => client
      ? const [
          ('Post a job', 'Add title, pay, area and shift timings from your client dashboard.'),
          ('Select applicants', 'Review who applied, shortlist, and choose who to hire.'),
          ('Message safely', 'Chat after hiring — phone numbers stay private until then.'),
        ]
      : const [
          ('Find work near you', 'Browse nearby or all jobs, check pay, area and timings, then apply.'),
          ('Connect with clients', 'Use Connects to reach clients, and earn coins by referring friends.'),
          ('Track everything', 'Applications, messages and earnings live in your worker dashboard.'),
        ];

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    timer?.cancel();
    for (final c in [first, last, qualification, currentRole, email, code]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final state = await ref.read(sessionProvider.notifier).fetchOnboarding();
      if (!mounted) return;
      first.text = state['first_name'] as String? ?? '';
      last.text = state['last_name'] as String? ?? '';
      qualification.text = state['qualification'] as String? ?? '';
      currentRole.text = state['current_role'] as String? ?? '';
      email.text = state['email'] as String? ?? '';
      final dobText = state['date_of_birth'] as String?;
      if (dobText != null) dob = DateTime.tryParse(dobText);
      final next = state['next_step'] as String? ?? 'done';
      if (next == 'done') return _land();
      setState(() => step = next == 'email' ? 'email' : next);
    } catch (_) {
      if (mounted) _land();
    }
  }

  void _land() {
    if (!mounted) return;
    context.go(client ? '/client' : '/');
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

  void _startCooldown() {
    timer?.cancel();
    cooldown = 30;
    timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) { t.cancel(); return; }
      setState(() => cooldown = cooldown > 0 ? cooldown - 1 : 0);
      if (cooldown <= 0) t.cancel();
    });
  }

  Future<void> saveProfile() async {
    if (first.text.trim().isEmpty || last.text.trim().isEmpty) {
      setState(() => error = 'Enter your first and last name');
      return;
    }
    if (dob == null) {
      setState(() => error = 'Select your date of birth');
      return;
    }
    if (qualification.text.trim().isEmpty && currentRole.text.trim().isEmpty) {
      setState(() => error = 'Add your qualification or current role');
      return;
    }
    await run(() async {
      final d = dob!;
      final iso = '${d.year.toString().padLeft(4, '0')}-'
          '${d.month.toString().padLeft(2, '0')}-'
          '${d.day.toString().padLeft(2, '0')}';
      await ref.read(sessionProvider.notifier).saveOnboardingProfile({
        'first_name': first.text.trim(),
        'last_name': last.text.trim(),
        'date_of_birth': iso,
        if (qualification.text.trim().isNotEmpty)
          'qualification': qualification.text.trim(),
        if (currentRole.text.trim().isNotEmpty)
          'current_role': currentRole.text.trim(),
      });
      if (mounted) setState(() => step = 'email');
    });
  }

  Future<void> sendEmailCode() async {
    final value = email.text.trim().toLowerCase();
    if (!RegExp(r'^[^\s@]+@gmail\.com$').hasMatch(value)) {
      setState(() => error = 'Enter a Gmail address');
      return;
    }
    await run(() async {
      await ref.read(sessionProvider.notifier).requestEmailOtp(value);
      if (!mounted) return;
      setState(() => step = 'emailOtp');
      _startCooldown();
    });
  }

  Future<void> verifyEmailCode() async {
    if (code.text.length != 6) {
      setState(() => error = 'Enter the 6-digit code');
      return;
    }
    await run(() async {
      await ref.read(sessionProvider.notifier)
          .verifyEmailOtp(email.text.trim().toLowerCase(), code.text);
      if (mounted) setState(() { step = 'tour'; tourPage = 0; });
    });
  }

  Future<void> finishTour() async {
    await run(() async {
      try {
        await ref.read(sessionProvider.notifier).completeTour();
      } catch (_) {
        // The tour never blocks entry.
      }
      _land();
    });
  }

  Widget field(TextEditingController c, String label,
          {TextInputType? keyboard, String? hint}) =>
      Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextField(
          controller: c,
          keyboardType: keyboard,
          decoration: InputDecoration(labelText: label, hintText: hint),
          onChanged: (_) { if (error != null) setState(() => error = null); },
        ),
      );

  @override
  Widget build(BuildContext context) {
    final titles = {
      'profile': 'Tell us about you',
      'email': 'Add your Gmail',
      'emailOtp': 'Verify your Gmail',
      'tour': 'Quick tour',
    };
    return Scaffold(
      appBar: AppBar(title: Text(titles[step] ?? 'Welcome')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (error != null) ...[
          Text(error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
          const SizedBox(height: 12),
        ],
        if (step == 'loading') const Center(child: CircularProgressIndicator()),
        if (step == 'profile') ...[
          const Text('Mobile number verified. A few details to finish signing up.'),
          const SizedBox(height: 16),
          field(first, 'First name'),
          field(last, 'Last name'),
          OutlinedButton(
            onPressed: busy
                ? null
                : () async {
                    final now = DateTime.now();
                    final picked = await showDatePicker(
                      context: context,
                      initialDate: dob ?? DateTime(now.year - 20),
                      firstDate: DateTime(now.year - 100),
                      lastDate: DateTime(now.year - 18, now.month, now.day),
                    );
                    if (picked != null && mounted) {
                      setState(() { dob = picked; error = null; });
                    }
                  },
            style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(52)),
            child: Text(dob == null
                ? 'Select date of birth'
                : 'Date of birth: ${dob!.day}/${dob!.month}/${dob!.year}'),
          ),
          const SizedBox(height: 12),
          field(qualification, 'Qualification', hint: 'e.g. BSc, ITI, 12th pass'),
          field(currentRole, 'Current role', hint: 'e.g. Student, shop helper'),
          const Text('Add your qualification or current role (either one).'),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: busy ? null : saveProfile,
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: Text(busy ? 'Saving…' : 'Continue'),
          ),
          TextButton(onPressed: busy ? null : _land, child: const Text('Finish later')),
        ],
        if (step == 'email') ...[
          const Text('Add your Gmail — we will send a 6-digit code to verify it.'),
          const SizedBox(height: 16),
          field(email, 'Gmail address',
              keyboard: TextInputType.emailAddress, hint: 'you@gmail.com'),
          FilledButton(
            onPressed: busy ? null : sendEmailCode,
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: Text(busy ? 'Sending…' : 'Send verification code'),
          ),
          TextButton(onPressed: busy ? null : _land, child: const Text('Finish later')),
        ],
        if (step == 'emailOtp') ...[
          Text('Code sent to ${email.text.trim()}'),
          const SizedBox(height: 16),
          TextField(
            controller: code,
            keyboardType: TextInputType.number,
            autofillHints: const [AutofillHints.oneTimeCode],
            inputFormatters: [
              FilteringTextInputFormatter.digitsOnly,
              LengthLimitingTextInputFormatter(6),
            ],
            decoration: const InputDecoration(labelText: 'Verification code'),
          ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: busy ? null : verifyEmailCode,
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: Text(busy ? 'Verifying…' : 'Verify Gmail'),
          ),
          TextButton(
            onPressed: busy || cooldown > 0 ? null : sendEmailCode,
            child: Text(cooldown > 0 ? 'Resend code (${cooldown}s)' : 'Resend code'),
          ),
          TextButton(
            onPressed: busy ? null : () => setState(() { step = 'email'; code.clear(); }),
            child: const Text('Change Gmail'),
          ),
        ],
        if (step == 'tour') ...[
          Text('Step ${tourPage + 1} of ${tour.length}'),
          const SizedBox(height: 12),
          Text(tour[tourPage].$1,
              style: Theme.of(context).textTheme.headlineSmall),
          const SizedBox(height: 8),
          Text(tour[tourPage].$2),
          const SizedBox(height: 24),
          FilledButton(
            onPressed: busy
                ? null
                : tourPage < tour.length - 1
                    ? () => setState(() => tourPage += 1)
                    : finishTour,
            style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
            child: Text(tourPage < tour.length - 1 ? 'Next' : 'Go to my dashboard'),
          ),
          TextButton(onPressed: busy ? null : finishTour, child: const Text('Skip tour')),
        ],
        if (busy) ...const [SizedBox(height: 16), LinearProgressIndicator()],
      ]),
    );
  }
}
