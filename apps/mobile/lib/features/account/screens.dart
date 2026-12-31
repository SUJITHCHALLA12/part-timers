import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/session.dart';
import '../stub/stub_data.dart';
import 'notifications.dart';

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

/// Screen 14 — notifications from GET /api/v1/notifications. Tapping
/// one marks it read (PATCH .../:id/read) and opens the relevant
/// list; "Mark all read" posts to .../read-all.
class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  Future<void> _open(
      BuildContext context, WidgetRef ref, AppNotification n) async {
    try {
      await ref.read(notificationsProvider.notifier).markRead(n.id);
    } catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(error))));
      }
    }
    if (n.route != null && context.mounted) context.push(n.route!);
  }

  Future<void> _markAll(BuildContext context, WidgetRef ref) async {
    try {
      await ref.read(notificationsProvider.notifier).markAllRead();
    } catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(error))));
      }
    }
  }

  String _when(DateTime at) {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final day = DateTime(at.year, at.month, at.day);
    if (day == today) return 'Today';
    if (today.difference(day).inDays == 1) return 'Yesterday';
    return '${at.day}/${at.month}/${at.year}';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final user = session.valueOrNull;
    final notifications = ref.watch(notificationsProvider);
    final hasUnread =
        notifications.valueOrNull?.any((n) => n.unread) ?? false;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [
          if (user != null && hasUnread)
            TextButton(
              onPressed: () => _markAll(context, ref),
              child: const Text('Mark all read',
                  style: TextStyle(color: Colors.white)),
            ),
        ],
      ),
      body: session.isLoading && user == null
          ? const Center(child: CircularProgressIndicator())
          : user == null
              ? StateBlock(
                  icon: Icons.lock_outline,
                  title: 'Sign in to see notifications',
                  text: 'Application updates and offers for your account '
                      'will appear here.',
                  action: 'Sign in',
                  onAction: () => context.push('/login'),
                )
              : RefreshIndicator(
                  onRefresh: () async {
                    ref.invalidate(unreadNotificationsProvider);
                    ref.invalidate(notificationsProvider);
                    await ref.read(notificationsProvider.future);
                  },
                  child: notifications.when(
                    loading: () => ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.all(16),
                      children: const [
                        Center(child: CircularProgressIndicator()),
                        SizedBox(height: 8),
                        Text('Loading notifications. This can take a '
                            'while on slow networks.'),
                      ],
                    ),
                    error: (error, _) => StateBlock(
                      icon: Icons.cloud_off_outlined,
                      title: 'Could not load notifications',
                      text: errorText(error),
                      action: 'Try again',
                      onAction: () => ref.invalidate(notificationsProvider),
                    ),
                    data: (list) => list.isEmpty
                        ? const StateBlock(
                            icon: Icons.notifications_outlined,
                            title: 'No notifications yet',
                            text: 'Application updates, offers and hires '
                                'will appear here.',
                          )
                        : ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: const EdgeInsets.all(16),
                            children: [
                              for (final n in list)
                                Card(
                                  child: ListTile(
                                    leading: Icon(
                                      n.unread
                                          ? Icons.notifications
                                          : Icons.notifications_outlined,
                                    ),
                                    title: Text(n.title,
                                        style: TextStyle(
                                          fontWeight: n.unread
                                              ? FontWeight.bold
                                              : FontWeight.normal,
                                        )),
                                    subtitle: Text(
                                        '${n.body}\n${_when(n.createdAt)}'),
                                    isThreeLine: true,
                                    trailing: n.route == null
                                        ? null
                                        : const Icon(Icons.chevron_right),
                                    onTap: () => _open(context, ref, n),
                                  ),
                                ),
                            ],
                          ),
                  ),
                ),
    );
  }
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

String _roleLabel(String? role) => switch (role) {
      'worker' => 'Find work',
      'employer' => 'Hire help',
      'both' => 'Find work and hire help',
      _ => 'Signed in',
    };

/// Screen 15 — settings: profile, sign out, account deletion.
class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  Future<void> _deleteAccount(BuildContext context, WidgetRef ref) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => const _DeleteAccountDialog(),
    );
    if (confirmed != true || !context.mounted) return;
    try {
      await ref.read(sessionProvider.notifier).deleteAccount();
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
            content: Text('Your account has been deleted.')));
        context.go('/');
      }
    } catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(error))));
      }
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final user = session.valueOrNull;
    final unread =
        ref.watch(unreadNotificationsProvider).valueOrNull ?? 0;
    final name = user?.name;
    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (session.isLoading) const LinearProgressIndicator(),
        Card(child: ListTile(
          leading: const CircleAvatar(child: Icon(Icons.person_outline)),
          title: Text(name == null || name.isEmpty ? 'Guest' : name),
          subtitle: Text(user == null
              ? 'Browsing without signing in'
              : _roleLabel(user.role)),
          trailing: user == null
              ? FilledButton(
                  onPressed: () => context.push('/login'),
                  child: const Text('Sign in'))
              : null,
        )),
        const SizedBox(height: 16),
        Card(child: Column(children: [
          ListTile(
            leading: const Icon(Icons.person_outline),
            title: const Text('Edit profile'),
            subtitle: const Text(
                'Quick start, worker and employer profiles, availability'),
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
            subtitle:
                const Text('Employer dashboard, post a job, applicants'),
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
            leading: Badge(
              isLabelVisible: unread > 0,
              label: Text('$unread'),
              child: const Icon(Icons.notifications_outlined),
            ),
            title: const Text('Notifications'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => context.push('/notifications'),
          ),
        ])),
        const SizedBox(height: 16),
        if (user != null) ...[
          OutlinedButton.icon(
            onPressed: () async {
              await ref.read(sessionProvider.notifier).signOut();
              if (context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Signed out.')));
              }
            },
            icon: const Icon(Icons.logout),
            label: const Text('Sign out'),
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () => _deleteAccount(context, ref),
            icon: Icon(Icons.delete_outline,
                color: Theme.of(context).colorScheme.error),
            label: Text('Delete account',
                style: TextStyle(
                    color: Theme.of(context).colorScheme.error)),
          ),
        ],
        const SizedBox(height: 12),
        const Text('Your phone number is never shown to guests or other '
            'workers. It is shared only after a hire is confirmed.'),
      ]),
    );
  }
}

/// Type-to-confirm guard for the irreversible DELETE /api/v1/auth/me.
class _DeleteAccountDialog extends StatefulWidget {
  const _DeleteAccountDialog();
  @override
  State<_DeleteAccountDialog> createState() => _DeleteAccountDialogState();
}

class _DeleteAccountDialogState extends State<_DeleteAccountDialog> {
  final _confirm = TextEditingController();

  @override
  void dispose() {
    _confirm.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ready = _confirm.text.trim() == 'DELETE';
    return AlertDialog(
      title: const Text('Delete your account?'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('This permanently deletes your account, profile '
              'and payment details, closes your open jobs and withdraws '
              'your open applications. Past job history is kept without '
              'your name or phone number. It cannot be undone.'),
          const SizedBox(height: 12),
          TextField(
            controller: _confirm,
            autocorrect: false,
            decoration: const InputDecoration(
              labelText: 'Type DELETE to confirm',
            ),
            onChanged: (_) => setState(() {}),
          ),
        ],
      ),
      actions: [
        TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Keep account')),
        FilledButton(
          onPressed: ready ? () => Navigator.pop(context, true) : null,
          child: const Text('Delete account'),
        ),
      ],
    );
  }
}
