import 'package:flutter/material.dart';

class AccountInfoScreen extends StatelessWidget {
  const AccountInfoScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Account information')),
    body: ListView(padding: const EdgeInsets.fromLTRB(18, 10, 18, 24), children: [
      const _AccountGroup(title: 'Personal information', children: [
        _AccountField(icon: Icons.person_outline, label: 'Full name', value: 'Add your name'),
        _AccountField(icon: Icons.email_outlined, label: 'Email address', value: 'Add an email (optional)'),
      ]),
      const SizedBox(height: 14),
      const _AccountGroup(title: 'Sign-in information', children: [
        _AccountField(icon: Icons.phone_iphone, label: 'Mobile number', value: '+91 ••••• •••••', detail: 'Used to sign in with OTP'),
      ]),
      const SizedBox(height: 14),
      const _AccountGroup(title: 'Your area', children: [
        _AccountField(icon: Icons.location_on_outlined, label: 'Home area', value: 'Indiranagar, Bengaluru', detail: 'An approximate area helps show nearby work.'),
      ]),
      const SizedBox(height: 16),
      OutlinedButton.icon(onPressed: () => _notice(context, 'Change mobile number'), icon: const Icon(Icons.swap_horiz), label: const Text('Change mobile number')),
      const SizedBox(height: 8),
      Text('Part-Timers does not ask for Aadhaar, PAN, bank details, or precise location history.', textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant)),
    ]),
  );

  static void _notice(BuildContext context, String item) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$item will be available when account updates are connected.')));
}

class _AccountGroup extends StatelessWidget {
  const _AccountGroup({required this.title, required this.children});
  final String title;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Card(child: Padding(padding: const EdgeInsets.fromLTRB(15, 12, 15, 5), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800)), const SizedBox(height: 6), ...children])));
}

class _AccountField extends StatelessWidget {
  const _AccountField({required this.icon, required this.label, required this.value, this.detail});
  final IconData icon;
  final String label, value;
  final String? detail;
  @override
  Widget build(BuildContext context) => ListTile(contentPadding: EdgeInsets.zero, leading: Icon(icon), title: Text(label, style: Theme.of(context).textTheme.bodySmall), subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(value, style: Theme.of(context).textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)), if (detail != null) Text(detail!, style: Theme.of(context).textTheme.bodySmall)]), trailing: IconButton(onPressed: () => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Editing $label will be available when accounts are connected.'))), icon: const Icon(Icons.edit_outlined))),
}
