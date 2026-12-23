import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});
  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  bool _nearby = true;
  bool _applicationUpdates = true;
  bool _employerUpdates = true;
  bool _showAvailability = true;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Settings')),
    body: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 24), children: [
      _SettingsCard(title: 'Profile', children: [
        ListTile(leading: const Icon(Icons.badge_outlined), title: const Text('Edit public profile'), subtitle: const Text('About, skills and availability'), trailing: const Icon(Icons.chevron_right), onTap: () => context.push('/profile/edit')),
        SwitchListTile(contentPadding: EdgeInsets.zero, secondary: const Icon(Icons.visibility_outlined), title: const Text('Show my availability'), subtitle: const Text('Let employers know when you can work'), value: _showAvailability, onChanged: (v) => setState(() => _showAvailability = v)),
      ]),
      _SettingsCard(title: 'Notifications', children: [
        SwitchListTile(contentPadding: EdgeInsets.zero, secondary: const Icon(Icons.near_me_outlined), title: const Text('Nearby job alerts'), subtitle: const Text('New shifts around your preferred area'), value: _nearby, onChanged: (v) => setState(() => _nearby = v)),
        SwitchListTile(contentPadding: EdgeInsets.zero, secondary: const Icon(Icons.assignment_outlined), title: const Text('Application updates'), value: _applicationUpdates, onChanged: (v) => setState(() => _applicationUpdates = v)),
        SwitchListTile(contentPadding: EdgeInsets.zero, secondary: const Icon(Icons.storefront_outlined), title: const Text('Employer updates'), subtitle: const Text('Messages about your job posts'), value: _employerUpdates, onChanged: (v) => setState(() => _employerUpdates = v)),
      ]),
      _SettingsCard(title: 'Privacy and location', children: [
        const ListTile(contentPadding: EdgeInsets.zero, leading: Icon(Icons.location_on_outlined), title: Text('Location use'), subtitle: Text('Used to show nearby jobs. We keep the last known location, not a trail.')),
        ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.tune), title: const Text('Search radius'), subtitle: const Text('Choose how far you’re willing to travel'), trailing: const Text('10 km'), onTap: () => context.push('/profile/edit')),
        ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.lock_outline), title: const Text('Privacy information'), trailing: const Icon(Icons.chevron_right), onTap: () => _notice(context, 'Privacy information')),
      ]),
      _SettingsCard(title: 'Account', children: [
        ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.manage_accounts_outlined), title: const Text('Account information'), trailing: const Icon(Icons.chevron_right), onTap: () => context.push('/account')),
        ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.help_outline), title: const Text('Help and support'), trailing: const Icon(Icons.chevron_right), onTap: () => _notice(context, 'Help and support')),
      ]),
      const Padding(padding: EdgeInsets.all(12), child: Text('Settings are saved on this device in the UI preview. Account sync will be connected with the API settings slice.', textAlign: TextAlign.center)),
    ]),
  );

  static void _notice(BuildContext context, String item) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$item will be available soon.')));
}

class _SettingsCard extends StatelessWidget {
  const _SettingsCard({required this.title, required this.children});
  final String title;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Card(margin: const EdgeInsets.only(bottom: 12), child: Padding(padding: const EdgeInsets.fromLTRB(15, 12, 15, 8), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800)), const SizedBox(height: 4), ...children])));
}
