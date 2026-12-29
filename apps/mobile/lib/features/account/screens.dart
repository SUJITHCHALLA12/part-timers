import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/session.dart';
import '../stub/stub_data.dart';

/// Screen 13 — messages. Honest labelled stub, no backend yet.
class MessagesScreen extends StatelessWidget {
  const MessagesScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Messages')),
        body: const StateBlock(
          icon: Icons.chat_outlined,
          title: 'Messaging is not available yet',
          text: 'When it arrives, you will chat here only with people you '
              'have applied to or hired. Your phone number stays private '
              'until a hire is confirmed.',
        ),
      );
}

/// Screen 14 — notifications. Honest labelled stub (FCM is Phase 6).
class NotificationsScreen extends StatelessWidget {
  const NotificationsScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Notifications')),
        body: const StateBlock(
          icon: Icons.notifications_outlined,
          title: 'No notifications yet',
          text: 'Application updates, hires and job reminders will appear '
              'here when notifications launch.',
        ),
      );
}

/// Screen 16 — earnings. Honest empty state, no fake numbers.
class EarningsScreen extends StatelessWidget {
  const EarningsScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Earnings')),
        body: const StateBlock(
          icon: Icons.payments_outlined,
          title: 'No earnings tracked yet',
          text: 'Part-Timers does not handle payments yet, so there is '
              'nothing to show. Completed jobs will appear here later.',
        ),
      );
}

/// Screen 15 — settings: profile, role switch, sign out (mixed real/stub).
class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final stub = ref.watch(stubProvider);
    final user = session.valueOrNull;
    final name = stub.profile.name.isNotEmpty ? stub.profile.name : user?.name;
    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (session.isLoading) const LinearProgressIndicator(),
        Card(child: ListTile(
          leading: const CircleAvatar(child: Icon(Icons.person_outline)),
          title: Text(name == null || name.isEmpty ? 'Guest' : name),
          subtitle: Text(user == null
              ? 'Browsing without signing in'
              : 'Signed in · ${stub.profile.role}${stub.profile.area.isEmpty ? '' : ' · ${stub.profile.area}'}'),
          trailing: user == null
              ? FilledButton(onPressed: () => context.push('/login'), child: const Text('Sign in'))
              : null,
        )),
        const SizedBox(height: 8),
        const Text('I am here to'),
        const SizedBox(height: 8),
        Wrap(spacing: 8, children: [
          for (final r in const [('worker', 'Find work'), ('employer', 'Hire help'), ('both', 'Both')])
            ChoiceChip(
              label: Text(r.$2),
              selected: stub.profile.role == r.$1,
              onSelected: (_) => ref.read(stubProvider.notifier).setRole(r.$1),
            ),
        ]),
        const SizedBox(height: 16),
        Card(child: Column(children: [
          ListTile(
            leading: const Icon(Icons.person_outline),
            title: const Text('Edit profile'),
            subtitle: const Text('Quick start, worker and employer profiles, availability'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => context.push('/my-profile'),
          ),
          ListTile(
            leading: const Icon(Icons.assignment_outlined),
            title: const Text('My applications'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => context.push('/applications'),
          ),
          ListTile(
            leading: const Icon(Icons.bookmark_outline),
            title: const Text('Saved jobs'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => context.push('/saved'),
          ),
          ListTile(
            leading: const Icon(Icons.work_outline),
            title: const Text('Hire help'),
            subtitle: const Text('Employer dashboard, post a job, applicants'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => context.push('/employer'),
          ),
          ListTile(
            leading: const Icon(Icons.payments_outlined),
            title: const Text('Earnings'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => context.push('/earnings'),
          ),
          ListTile(
            leading: const Icon(Icons.account_balance_wallet_outlined),
            title: const Text('Payment details'),
            subtitle: const Text(
                'How you get paid, billing details — payments coming soon'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => context.push('/payment-details'),
          ),
          ListTile(
            leading: const Icon(Icons.notifications_outlined),
            title: const Text('Notifications'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => context.push('/notifications'),
          ),
        ])),
        const SizedBox(height: 16),
        if (user != null)
          OutlinedButton.icon(
            onPressed: () async {
              await ref.read(sessionProvider.notifier).signOut();
              if (context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Signed out.')));
              }
            },
            icon: const Icon(Icons.logout),
            label: const Text('Sign out'),
          ),
        const SizedBox(height: 12),
        const Text('Your phone number is never shown to guests or other '
            'workers. It is shared only after a hire is confirmed.'),
      ]),
    );
  }
}
