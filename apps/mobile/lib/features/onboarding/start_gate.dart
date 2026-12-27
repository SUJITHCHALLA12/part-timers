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
    setState(() => seen = true);
    await _store.write(key: 'onboarded', value: '1');
  }

  @override
  Widget build(BuildContext context) {
    if (seen == true) return const Shell();
    final title = Theme.of(context).textTheme.headlineMedium;
    return Scaffold(
      body: SafeArea(
        child: seen == null
            ? Center(child: Text('Part-Timers', style: title))
            : ListView(padding: const EdgeInsets.all(24), children: [
                Text('Part-time work near you', style: title),
                const SizedBox(height: 24),
                const ListTile(leading: Icon(Icons.place_outlined), title: Text('Find jobs you can go to in person')),
                const ListTile(leading: Icon(Icons.visibility_outlined), title: Text('Browse without signing in')),
                const ListTile(leading: Icon(Icons.lock_outline), title: Text('Your phone number is not shown to guests')),
                const SizedBox(height: 24),
                FilledButton(onPressed: _start, child: const Text('See jobs')),
              ]),
      ),
    );
  }
}
