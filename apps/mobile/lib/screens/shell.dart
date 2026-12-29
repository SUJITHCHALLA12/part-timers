import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../features/account/screens.dart';
import '../features/auth/session.dart';
import '../features/jobs/screens.dart';
import '../features/worker/screens.dart';

/// Bottom-tab shell. Signed out: guest home first (browse without an
/// account). Signed in: worker dashboard first.
///
/// Back behaviour: tabs live in an [IndexedStack] on the root route, so
/// without interception system back has no route to pop and exits the
/// app from any tab. Instead back walks tab history, lands on Home, and
/// only a second back within two seconds at Home exits (hint shown
/// after the first). Pushed routes/dialogs sit above this route and
/// pop normally before this handler runs.
class Shell extends ConsumerStatefulWidget {
  const Shell({super.key});
  @override
  ConsumerState<Shell> createState() => _ShellState();
}

class _ShellState extends ConsumerState<Shell> {
  var index = 0;
  final _history = <int>[];
  DateTime? _lastBackAtHome;

  void _select(int i) {
    if (i == index) return;
    setState(() {
      _history.add(index);
      index = i;
      _lastBackAtHome = null;
    });
  }

  void _onBack() {
    if (_history.isNotEmpty) {
      setState(() => index = _history.removeLast());
      return;
    }
    if (index != 0) {
      setState(() => index = 0);
      return;
    }
    final now = DateTime.now();
    if (_lastBackAtHome != null &&
        now.difference(_lastBackAtHome!) < const Duration(seconds: 2)) {
      SystemNavigator.pop();
      return;
    }
    _lastBackAtHome = now;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(const SnackBar(
        content: Text('Press back again to exit'),
        duration: Duration(seconds: 2),
      ));
  }

  @override
  Widget build(BuildContext context) {
    final signedIn = ref.watch(sessionProvider).valueOrNull != null;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _onBack();
      },
      child: Scaffold(
        body: IndexedStack(index: index, children: [
          signedIn ? const WorkerDashboard() : const GuestHome(),
          const GuestHome(),
          const ApplicationsScreen(),
          const MessagesScreen(),
          const SettingsScreen(),
        ]),
        bottomNavigationBar: NavigationBar(
          selectedIndex: index,
          onDestinationSelected: _select,
          destinations: const [
            NavigationDestination(icon: Icon(Icons.home_outlined), label: 'Home'),
            NavigationDestination(icon: Icon(Icons.search), label: 'Jobs'),
            NavigationDestination(
                icon: Icon(Icons.assignment_outlined), label: 'Applications'),
            NavigationDestination(icon: Icon(Icons.chat_outlined), label: 'Messages'),
            NavigationDestination(icon: Icon(Icons.person_outline), label: 'Profile'),
          ],
        ),
      ),
    );
  }
}
