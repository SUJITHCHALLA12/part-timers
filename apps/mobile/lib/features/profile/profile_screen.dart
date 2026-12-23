import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Profile'), actions: [IconButton(tooltip: 'Settings', icon: const Icon(Icons.settings_outlined), onPressed: () => context.push('/settings'))]),
      body: ListView(padding: const EdgeInsets.fromLTRB(18, 8, 18, 24), children: [
        Card(child: Padding(padding: const EdgeInsets.all(18), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [const CircleAvatar(radius: 32, child: Icon(Icons.person_outline, size: 34)), const SizedBox(width: 14), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('Your name', style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)), const SizedBox(height: 3), const Text('Local worker · Indiranagar, Bengaluru'), const SizedBox(height: 5), const Row(children: [Icon(Icons.verified_outlined, size: 16, color: Colors.teal), SizedBox(width: 4), Text('Phone verified')])])), IconButton(tooltip: 'Edit profile', onPressed: () => context.push('/profile/edit'), icon: const Icon(Icons.edit_outlined))]),
          const SizedBox(height: 18),
          ClipRRect(borderRadius: BorderRadius.circular(20), child: const LinearProgressIndicator(value: .68, minHeight: 7)),
          const SizedBox(height: 8),
          Text('Profile 68% complete · Add your skills and availability', style: theme.textTheme.bodySmall),
        ]))),
        const SizedBox(height: 15),
        _ProfileSection(title: 'About', trailing: 'Edit', onTap: () => context.push('/profile/edit'), child: const Text('Add a short introduction so nearby employers know what work you’re looking for.')),
        _ProfileSection(title: 'Skills', trailing: 'Add', onTap: () => context.push('/profile/edit'), child: Wrap(spacing: 7, runSpacing: 2, children: const [Chip(label: Text('Customer service')), Chip(label: Text('Food prep')), Chip(label: Text('Stocking'))])),
        _ProfileSection(title: 'Experience', trailing: 'Add', onTap: () => context.push('/profile/edit'), child: const ListTile(contentPadding: EdgeInsets.zero, leading: CircleAvatar(child: Icon(Icons.storefront_outlined)), title: Text('Add your past local work'), subtitle: Text('Shop, café, delivery, events and more'))),
        _ProfileSection(title: 'Availability', trailing: 'Edit', onTap: () => context.push('/profile/edit'), child: const Row(children: [Icon(Icons.calendar_month_outlined, size: 19), SizedBox(width: 8), Expanded(child: Text('Weekdays · Evenings · Weekends'))])),
        const SizedBox(height: 6),
        Card(child: Column(children: [
          ListTile(leading: const Icon(Icons.manage_accounts_outlined), title: const Text('Account information'), subtitle: const Text('Name, phone and email'), trailing: const Icon(Icons.chevron_right), onTap: () => context.push('/account')),
          const Divider(height: 1, indent: 16, endIndent: 16),
          ListTile(leading: const Icon(Icons.tune), title: const Text('Profile and app settings'), subtitle: const Text('Location, notifications and privacy'), trailing: const Icon(Icons.chevron_right), onTap: () => context.push('/settings')),
          const Divider(height: 1, indent: 16, endIndent: 16),
          ListTile(leading: const Icon(Icons.help_outline), title: const Text('Help and support'), trailing: const Icon(Icons.chevron_right), onTap: () => _info(context, 'Help and support')),
        ])),
        const SizedBox(height: 14),
        OutlinedButton.icon(onPressed: () => context.go('/login'), icon: const Icon(Icons.logout), label: const Text('Log out')),
      ]),
    );
  }

  static void _info(BuildContext context, String title) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$title will be available soon.')));
}

class _ProfileSection extends StatelessWidget {
  const _ProfileSection({required this.title, required this.trailing, required this.onTap, required this.child});
  final String title, trailing;
  final VoidCallback onTap;
  final Widget child;
  @override
  Widget build(BuildContext context) => Card(margin: const EdgeInsets.only(bottom: 10), child: Padding(padding: const EdgeInsets.fromLTRB(15, 13, 15, 14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Row(children: [Expanded(child: Text(title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800))), TextButton(onPressed: onTap, child: Text(trailing))]), const SizedBox(height: 5), child])));
}
