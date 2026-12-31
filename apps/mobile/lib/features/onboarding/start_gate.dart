import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../../screens/shell.dart';

/// Splash while reading the flag, then onboarding once, then the app.
class StartGate extends StatefulWidget {
  const StartGate({super.key});
  @override
  State<StartGate> createState() => _State();
}

class _State extends State<StartGate> {
  static const _store = FlutterSecureStorage();
  bool? seen;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    String? value;
    try {
      value = await _store.read(key: 'onboarded');
    } catch (_) {
      // Unreadable storage: show onboarding again.
    }
    if (mounted) setState(() => seen = value != null);
  }

  Future<void> _start() async {
    // Enter the app even if the flag cannot be saved; worst case the
    // onboarding shows again next launch instead of trapping the user.
    setState(() => seen = true);
    try {
      await _store.write(key: 'onboarded', value: '1');
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    if (seen == true) return const Shell();
    final theme = Theme.of(context);
    final title = theme.textTheme.headlineMedium;
    return Scaffold(
      body: SafeArea(
        child: seen == null
            ? Center(
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Icon(Icons.handshake_outlined,
                      size: 56, color: theme.colorScheme.primary),
                  const SizedBox(height: 16),
                  Text('Part-Timers', style: title),
                  const SizedBox(height: 24),
                  const CircularProgressIndicator(),
                ]),
              )
            : ListView(padding: const EdgeInsets.all(24), children: [
                Icon(Icons.handshake_outlined,
                    size: 56, color: theme.colorScheme.primary),
                const SizedBox(height: 16),
                Text('Part-time work near you', style: title),
                const SizedBox(height: 8),
                const Text(
                    'For workers looking for shifts nearby, and employers hiring local help.'),
                const SizedBox(height: 24),
                const ListTile(
                    leading: Icon(Icons.place_outlined),
                    title: Text('Find jobs you can go to in person')),
                const ListTile(
                    leading: Icon(Icons.visibility_outlined),
                    title: Text('Browse without signing in')),
                const ListTile(
                    leading: Icon(Icons.lock_outline),
                    title: Text(
                        'Your phone number is shared only after a confirmed hire')),
                const ListTile(
                    leading: Icon(Icons.work_outline),
                    title: Text('Hiring? Post a job free from the app')),
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: _start,
                  style: FilledButton.styleFrom(
                      minimumSize: const Size.fromHeight(52)),
                  child: const Text('See jobs'),
                ),
              ]),
      ),
    );
  }
}
