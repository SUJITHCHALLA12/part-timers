import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../features/account/screens.dart';
import '../features/auth/session.dart';
import '../features/jobs/screens.dart';
import '../features/worker/screens.dart';

/// Bottom-tab shell. Signed out: guest home first (browse without an
/// account). Signed in: worker dashboard first. All tabs are the new
/// v2/stub screens — no legacy tabs remain in the shell.
class Shell extends ConsumerStatefulWidget {
  const Shell({super.key});
  @override
  ConsumerState<Shell> createState() => _ShellState();
}

class _ShellState extends ConsumerState<Shell> {
  var index = 0;

  @override
  Widget build(BuildContext context) {
    final signedIn = ref.watch(sessionProvider).valueOrNull != null;
    return Scaffold(
      body: IndexedStack(index: index, children: [
        signedIn ? const WorkerDashboard() : const GuestHome(),
        const GuestHome(),
        const ApplicationsScreen(),
        const MessagesScreen(),
        const SettingsScreen(),
      ]),
      bottomNavigationBar: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: (i) => setState(() => index = i),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.search), label: 'Jobs'),
          NavigationDestination(icon: Icon(Icons.assignment_outlined), label: 'Applications'),
          NavigationDestination(icon: Icon(Icons.chat_outlined), label: 'Messages'),
          NavigationDestination(icon: Icon(Icons.person_outline), label: 'Profile'),
        ],
      ),
    );
  }
}
