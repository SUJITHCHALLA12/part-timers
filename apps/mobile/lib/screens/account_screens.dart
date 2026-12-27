import 'package:flutter/material.dart';
import '../data/job.dart';
import '../data/job_repository.dart';
import '../services/api_client.dart';
import '../widgets/states.dart';
import 'login_screen.dart';

class ApplicationsScreen extends StatefulWidget {
  const ApplicationsScreen({super.key});
  @override
  State<ApplicationsScreen> createState() => _ApplicationsScreenState();
}

class _ApplicationsScreenState extends State<ApplicationsScreen> {
  List<Job>? jobs;
  String message = 'Tap refresh to see your applications.';

  Future<void> load() async {
    if (!useMock && !await ensureLoggedIn(context)) return;
    try {
      jobs = await fetchApplied();
      message = 'No applications yet.';
    } catch (e) {
      message = '$e';
    }
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Applications'), actions: [IconButton(tooltip: 'Refresh', onPressed: load, icon: const Icon(Icons.refresh))]),
        body: jobs == null || jobs!.isEmpty
            ? StateMessage(icon: Icons.assignment_outlined, title: 'Applications', text: message, action: 'Refresh', onAction: load)
            : ListView(padding: const EdgeInsets.all(16), children: [
                for (final j in jobs!)
                  Card(child: ListTile(title: Text(j.title), subtitle: Text(j.payLabel), trailing: Chip(label: Text(j.status == 'filled' ? 'Filled' : 'Applied')))),
              ]),
      );
}

class MessagesScreen extends StatelessWidget {
  const MessagesScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Messages')),
        // API: messaging endpoints do not exist yet.
        body: const StateMessage(icon: Icons.chat_outlined, title: 'No messages', text: 'Messaging is not available yet.'),
      );
}

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key});
  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final name = TextEditingController(), area = TextEditingController();
  String phone = '';
  var loaded = false;

  @override
  void dispose() {
    name.dispose();
    area.dispose();
    super.dispose();
  }

  Future<void> run(Future<void> Function() action) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await action();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e')));
    }
    if (mounted) setState(() {});
  }

  Future<void> load() => run(() async {
        if (!useMock && !await ensureLoggedIn(context)) return;
        final me = await fetchMe();
        name.text = '${me['name'] ?? ''}';
        area.text = '${me['area'] ?? ''}';
        phone = '${me['phone'] ?? ''}';
        loaded = true;
      });

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Profile')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          if (!loaded) FilledButton(onPressed: load, child: const Text('Log in / load profile')) else ...[
            const CircleAvatar(radius: 36, child: Icon(Icons.person, size: 36)),
            ListTile(title: const Text('Phone'), subtitle: Text(phone)),
            TextField(controller: name, decoration: const InputDecoration(labelText: 'Name')),
            const SizedBox(height: 12),
            TextField(controller: area, decoration: const InputDecoration(labelText: 'Area')),
            const SizedBox(height: 12),
            FilledButton(onPressed: () => run(() => saveMe(name.text.trim(), area.text.trim())), child: const Text('Save')),
            TextButton(onPressed: () => run(() async { await api.logout(); loaded = false; }), child: const Text('Log out')),
          ],
        ]),
      );
}
