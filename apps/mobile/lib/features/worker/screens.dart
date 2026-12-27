import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/session.dart';
import '../jobs/data.dart';
import 'applications.dart';
import '../jobs/screens.dart' show JobCard;
import '../stub/stub_data.dart';

const _categories = ['Shop helper', 'Cafe', 'Delivery', 'Tutoring', 'Cleaning', 'Events', 'Office help', 'Other'];

/// Screen 5 — profile setup. Stub repository; auth/me read is real.
class ProfileSetupScreen extends ConsumerStatefulWidget {
  const ProfileSetupScreen({super.key});
  @override
  ConsumerState<ProfileSetupScreen> createState() => _ProfileSetupState();
}

class _ProfileSetupState extends ConsumerState<ProfileSetupScreen> {
  final name = TextEditingController(), area = TextEditingController(), availability = TextEditingController();
  String role = 'worker';
  final picked = <String>{};
  String? error;
  bool loaded = false;

  @override
  void dispose() {
    name.dispose();
    area.dispose();
    availability.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    final stub = ref.watch(stubProvider);
    if (!loaded) {
      loaded = true;
      name.text = stub.profile.name.isNotEmpty ? stub.profile.name : (session.valueOrNull?.name ?? '');
      area.text = stub.profile.area;
      availability.text = stub.profile.availability;
      role = stub.profile.role;
      picked.addAll(stub.profile.categories);
    }
    return Scaffold(
      appBar: AppBar(title: const Text('Your profile')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        const StubBanner(),
        if (session.isLoading) const LinearProgressIndicator(),
        if (session.valueOrNull == null)
          Card(child: ListTile(
            leading: const Icon(Icons.lock_outline),
            title: const Text('Sign in to save your profile'),
            trailing: FilledButton(onPressed: () => context.push('/login'), child: const Text('Sign in')),
          )),
        TextField(controller: name, decoration: const InputDecoration(labelText: 'Your name')),
        const SizedBox(height: 12),
        TextField(controller: area, decoration: const InputDecoration(labelText: 'Your area (not exact address)')),
        const SizedBox(height: 12),
        TextField(controller: availability, decoration: const InputDecoration(labelText: 'Availability, e.g. Weekends, evenings')),
        const SizedBox(height: 16),
        const Text('I am here to'),
        Wrap(spacing: 8, children: [
          for (final r in const [('worker', 'Find work'), ('employer', 'Hire help'), ('both', 'Both')])
            ChoiceChip(label: Text(r.$2), selected: role == r.$1, onSelected: (_) => setState(() => role = r.$1)),
        ]),
        const SizedBox(height: 16),
        const Text('Work categories'),
        Wrap(spacing: 8, children: [
          for (final c in _categories)
            FilterChip(
              label: Text(c),
              selected: picked.contains(c),
              onSelected: (on) => setState(() => on ? picked.add(c) : picked.remove(c)),
            ),
        ]),
        if (error != null) ...[const SizedBox(height: 12), Text(error!, style: TextStyle(color: Theme.of(context).colorScheme.error))],
        const SizedBox(height: 20),
        FilledButton(
          onPressed: () {
            if (name.text.trim().isEmpty || area.text.trim().isEmpty) {
              setState(() => error = 'Add your name and area to continue.');
              return;
            }
            ref.read(stubProvider.notifier).saveProfile(Profile(
                  name: name.text.trim(), role: role, area: area.text.trim(),
                  categories: picked.toList(), availability: availability.text.trim(),
                ));
            ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Profile saved on this phone (sample).')));
            context.pop();
          },
          child: const Text('Save profile'),
        ),
      ]),
    );
  }
}

/// Screen 6 — worker dashboard. Nearby jobs real, summary stub.
class WorkerDashboard extends ConsumerWidget {
  const WorkerDashboard({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final stub = ref.watch(stubProvider);
    final jobs = ref.watch(jobsProvider((q: '', category: null)));
    final applications = ref.watch(applicationsProvider);
    final active = applications.valueOrNull?.where((a) => a.status != 'withdrawn').length ?? 0;
    final name = stub.profile.name.isNotEmpty ? stub.profile.name : session.valueOrNull?.name;
    return Scaffold(
      appBar: AppBar(title: const Text('Part-Timers'), actions: [
        IconButton(tooltip: 'Notifications', icon: const Icon(Icons.notifications_outlined), onPressed: () => context.push('/notifications')),
        IconButton(tooltip: 'Saved jobs', icon: const Icon(Icons.bookmark_outline), onPressed: () => context.push('/saved')),
      ]),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(jobsProvider((q: '', category: null)).future),
        child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.all(16), children: [
          Text(name == null || name.isEmpty ? 'Find part-time work near you' : 'Namaste, $name',
              style: Theme.of(context).textTheme.headlineSmall),
          const SizedBox(height: 12),
          if (!stub.profile.complete)
            Card(child: ListTile(
              leading: const Icon(Icons.person_outline),
              title: const Text('Complete your profile'),
              subtitle: const Text('Employers nearby can find you faster.'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => context.push('/profile-setup'),
            )),
          Row(children: [
            Expanded(child: _SummaryCard(label: 'Applications', value: '$active', icon: Icons.assignment_outlined, onTap: () => context.push('/applications'))),
            const SizedBox(width: 12),
            Expanded(child: _SummaryCard(label: 'Saved', value: '${stub.savedIds.length}', icon: Icons.bookmark_outline, onTap: () => context.push('/saved'))),
          ]),
          const SizedBox(height: 8),
          Card(child: ListTile(
            leading: const Icon(Icons.work_outline),
            title: const Text('Hire help instead?'),
            subtitle: const Text('Post a part-time job near you.'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => context.push('/employer'),
          )),
          const SizedBox(height: 16),
          Text('Jobs near you', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          ...jobs.when(
            loading: () => const [LinearProgressIndicator(), Text('Loading jobs. This can take a while on slow networks.')],
            error: (e, _) => [
              const Text('Could not load jobs. Check your connection.'),
              FilledButton(onPressed: () => ref.invalidate(jobsProvider((q: '', category: null))), child: const Text('Try again')),
            ],
            data: (list) => list.isEmpty
                ? const [Text('No open jobs right now. Pull down to refresh, or widen your area.')]
                : [for (final j in list.take(10)) JobCard(job: j)],
          ),
        ]),
      ),
    );
  }
}

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({required this.label, required this.value, required this.icon, required this.onTap});
  final String label, value;
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Card(
        child: ListTile(
          leading: Icon(icon),
          title: Text(value, style: Theme.of(context).textTheme.headlineSmall),
          subtitle: Text(label),
          onTap: onTap,
        ),
      );
}

/// Screen 7 — application history from the v2 API.
class ApplicationsScreen extends ConsumerWidget {
  const ApplicationsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final applications = ref.watch(applicationsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('My applications')),
      body: applications.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (error, _) => StateBlock(
          icon: Icons.cloud_off_outlined,
          title: 'Could not load applications',
          text: errorText(error),
          action: 'Try again',
          onAction: () => ref.invalidate(applicationsProvider),
        ),
        data: (apps) => apps.isEmpty
            ? StateBlock(
                icon: Icons.assignment_outlined,
                title: 'No applications yet',
                text: 'Jobs you apply to will appear here with their status.',
                action: 'Browse jobs',
                onAction: () => context.go('/'),
              )
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  for (final application in apps)
                    Card(
                      child: ListTile(
                        title: Text(application.title),
                        subtitle: Text(
                          '${application.pay}\\n${application.area}',
                        ),
                        isThreeLine: true,
                        trailing: application.status == 'applied'
                            ? PopupMenuButton<String>(
                                tooltip: 'Application actions',
                                onSelected: (action) async {
                                  if (action != 'withdraw') return;
                                  try {
                                    await withdrawApplication(ref, application.id);
                                    if (context.mounted) {
                                      ScaffoldMessenger.of(context).showSnackBar(
                                        const SnackBar(content: Text('Application withdrawn.')),
                                      );
                                    }
                                  } catch (error) {
                                    if (context.mounted) {
                                      ScaffoldMessenger.of(context).showSnackBar(
                                        SnackBar(content: Text(errorText(error))),
                                      );
                                    }
                                  }
                                },
                                itemBuilder: (_) => const [
                                  PopupMenuItem(
                                    value: 'withdraw',
                                    child: Text('Withdraw application'),
                                  ),
                                ],
                                child: Chip(label: Text(application.status)),
                              )
                            : Chip(label: Text(application.status)),
                      ),
                    ),
                ],
              ),
      ),
    );
  }
}

/// Screen 8 — saved jobs. Saved ids are local; job data re-fetched real.
class SavedJobsScreen extends ConsumerWidget {
  const SavedJobsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final saved = ref.watch(stubProvider).savedIds;
    final jobs = ref.watch(jobsProvider((q: '', category: null)));
    return Scaffold(
      appBar: AppBar(title: const Text('Saved jobs')),
      body: saved.isEmpty
          ? StateBlock(
              icon: Icons.bookmark_outline,
              title: 'Nothing saved yet',
              text: 'Tap the bookmark on a job to keep it here.',
              action: 'Browse jobs',
              onAction: () => context.go('/'),
            )
          : jobs.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => StateBlock(
                icon: Icons.cloud_off_outlined,
                title: 'Could not load saved jobs',
                text: 'Check your connection and try again.',
                action: 'Try again',
                onAction: () => ref.invalidate(jobsProvider((q: '', category: null))),
              ),
              data: (list) {
                final shown = list.where((j) => saved.contains(j.id)).toList();
                if (shown.isEmpty) {
                  return const StateBlock(
                    icon: Icons.bookmark_outline,
                    title: 'Saved jobs are no longer open',
                    text: 'They may have been filled or closed.',
                  );
                }
                return ListView(padding: const EdgeInsets.all(16), children: [for (final j in shown) JobCard(job: j)]);
              },
            ),
    );
  }
}
