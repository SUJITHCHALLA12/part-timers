import 'package:flutter/material.dart';
import '../services/api_client.dart';
import '../widgets/states.dart';
import 'jobs_screen.dart';
import 'login_screen.dart';

class Shell extends StatefulWidget {
  const Shell({super.key});
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  var index = 1; // Start on Jobs until Home is built.

  Widget pending(String name) => Scaffold(
        appBar: AppBar(title: Text(name)),
        body: StateMessage(icon: Icons.construction, title: '$name is not built yet', text: 'Coming in the next batch.'),
      );

  Widget profile() => Scaffold(
        appBar: AppBar(title: const Text('Profile')),
        body: Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
          FilledButton(onPressed: () => ensureLoggedIn(context), child: const Text('Log in')),
          TextButton(
            onPressed: () async {
              await api.logout();
              if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Logged out')));
            },
            child: const Text('Log out'),
          ),
        ])),
      );

  @override
  Widget build(BuildContext context) => Scaffold(
        // IndexedStack keeps each tab's state.
        body: IndexedStack(index: index, children: [pending('Home'), const JobsScreen(), pending('Applications'), pending('Messages'), profile()]),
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
