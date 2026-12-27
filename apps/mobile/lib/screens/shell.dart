import 'package:flutter/material.dart';
import 'account_screens.dart';
import 'home_screen.dart';
import 'jobs_screen.dart';

class Shell extends StatefulWidget {
  const Shell({super.key});
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  var index = 0;

  @override
  Widget build(BuildContext context) => Scaffold(
        // IndexedStack keeps each tab's state.
        body: IndexedStack(index: index, children: [
          HomeScreen(onBrowse: () => setState(() => index = 1)),
          const JobsScreen(),
          const ApplicationsScreen(),
          const MessagesScreen(),
          const ProfileScreen(),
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
