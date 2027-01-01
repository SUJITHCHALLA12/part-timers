import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../account/messages_earnings.dart' show openChatForApplication;
import '../account/notifications.dart';
import '../applications/contact.dart';
import '../applications/outcome.dart';
import '../auth/session.dart';
import '../jobs/data.dart';
import '../jobs/saved.dart';
import 'profile.dart';
import 'applications.dart';
import '../connects/screens.dart' show ConnectsEntryCard;
import '../employer/screens.dart' show ClientDashboard;
import '../jobs/screens.dart' show CategoryTile, JobCard, workKinds;
import '../roles.dart';
import '../stub/stub_data.dart';
import '../shell_tab.dart';

/// Profile setup persists display name and general area in the v2 API.
class ProfileSetupScreen extends ConsumerStatefulWidget {
  const ProfileSetupScreen({super.key});
  @override
  ConsumerState<ProfileSetupScreen> createState() => _ProfileSetupState();
}

class _ProfileSetupState extends ConsumerState<ProfileSetupScreen> {
  final name = TextEditingController();
  final area = TextEditingController();
  String? error;
  bool loaded = false;
  bool saving = false;

  @override
  void dispose() {
    name.dispose();
    area.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final displayName = name.text.trim();
    final workerArea = area.text.trim();
    if (displayName.isEmpty || workerArea.isEmpty) {
      setState(() => error = 'Add your name and area to continue.');
      return;
    }
    if (ref.read(sessionProvider).valueOrNull == null) {
      await context.push<bool>('/login');
      return;
    }
    setState(() { saving = true; error = null; });
    try {
      await saveMyProfile(ref, displayName: displayName, area: workerArea);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Profile saved.')));
        context.pop();
      }
    } catch (failure) {
      if (mounted) setState(() => error = errorText(failure));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    final profile = ref.watch(myProfileProvider);
    if (!loaded && profile.hasValue) {
      loaded = true;
      name.text = profile.valueOrNull?.displayName ?? session.valueOrNull?.name ?? '';
      area.text = profile.valueOrNull?.area ?? '';
    }
    final signedIn = session.valueOrNull != null;
    return Scaffold(
      appBar: AppBar(title: const Text('Your profile')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (profile.isLoading && signedIn) const LinearProgressIndicator(),
        if (profile.hasError && signedIn) ...[
          Text(errorText(profile.error!)),
          TextButton(onPressed: () => ref.invalidate(myProfileProvider), child: const Text('Reload profile')),
        ],
        if (!signedIn)
          Card(child: ListTile(
            leading: const Icon(Icons.lock_outline),
            title: const Text('Sign in to save your profile'),
            trailing: FilledButton(onPressed: () => context.push('/login'), child: const Text('Sign in')),
          )),
        TextField(
          controller: name,
          textCapitalization: TextCapitalization.words,
          decoration: const InputDecoration(labelText: 'Your name'),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: area,
          textCapitalization: TextCapitalization.words,
          decoration: const InputDecoration(labelText: 'Your area (not exact address)'),
        ),
        if (error != null) ...[
          const SizedBox(height: 12),
          Text(error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
        ],
        const SizedBox(height: 20),
        FilledButton(
          onPressed: saving ? null : _save,
          child: Text(saving ? 'Saving profile...' : 'Save profile'),
        ),
      ]),
    );
  }
}

/// Worker dashboard (signed-in home for workers): welcome, shortcuts,
/// category slider and job feed. Signed-out visitors get the
/// guest/marketing home instead (shell.dart), and a client-only
/// account landing here (the shell's Home tab) gets the distinct
/// client dashboard, never the worker feed. 'both' accounts see this
/// dashboard plus a card into the client one.
class WorkerDashboard extends ConsumerStatefulWidget {
  const WorkerDashboard({super.key});
  @override
  ConsumerState<WorkerDashboard> createState() => _WorkerDashboardState();
}

class _WorkerDashboardState extends ConsumerState<WorkerDashboard> {
  String? kind;

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    if (isClientOnlyRole(session.valueOrNull?.role)) {
      return const ClientDashboard();
    }
    final savedCount = ref.watch(savedJobsProvider).valueOrNull?.length ?? 0;
    final unread = ref.watch(unreadNotificationsProvider).valueOrNull ?? 0;
    final profile = ref.watch(myProfileProvider);
    final jobs = ref.watch(jobsProvider((q: kind ?? '', category: null, lat: null, lng: null)));
    final applications = ref.watch(applicationsProvider);
    final active = applications.valueOrNull?.where((a) => a.status != 'withdrawn').length ?? 0;
    final name = profile.valueOrNull?.displayName ?? session.valueOrNull?.name;
    return Scaffold(
      appBar: AppBar(title: const Text('Part-Timers · Worker'), actions: [
        IconButton(
          tooltip: 'Notifications',
          icon: Badge(
            isLabelVisible: unread > 0,
            label: Text('$unread'),
            child: const Icon(Icons.notifications_outlined),
          ),
          onPressed: () => context.push('/notifications'),
        ),
        IconButton(tooltip: 'Saved jobs', icon: const Icon(Icons.bookmark_outline), onPressed: () => context.push('/saved')),
      ]),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(savedJobsProvider);
          ref.invalidate(unreadNotificationsProvider);
          ref.invalidate(applicationsProvider);
          ref.invalidate(jobsProvider((q: kind ?? '', category: null, lat: null, lng: null)));
          await ref.read(jobsProvider((q: kind ?? '', category: null, lat: null, lng: null)).future);
        },
        child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.all(16), children: [
          Text(name == null || name.isEmpty ? 'Find part-time work near you' : 'Namaste, $name',
              style: Theme.of(context).textTheme.headlineSmall),
          const SizedBox(height: 12),
          if (profile.valueOrNull?.complete != true)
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
            Expanded(child: _SummaryCard(label: 'Saved', value: '$savedCount', icon: Icons.bookmark_outline, onTap: () => context.push('/saved'))),
          ]),
          const SizedBox(height: 8),
          const ConnectsEntryCard(),
          Card(child: ListTile(
            leading: const Icon(Icons.work_outline),
            title: Text(canHireRole(session.valueOrNull?.role)
                ? 'Client dashboard'
                : 'Hire help instead?'),
            subtitle: Text(canHireRole(session.valueOrNull?.role)
                ? 'Your posts, applicants and connects as a client.'
                : 'Post a part-time job near you.'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => context.push('/client'),
          )),
          Card(child: ListTile(
            leading: const Icon(Icons.person_outline),
            title: const Text('My profile'),
            subtitle: Text(profile.valueOrNull?.complete == true
                ? 'Ready to apply'
                : 'Add your name, area and skills'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => context.push('/my-profile'),
          )),
          const Padding(padding: EdgeInsets.only(top: 16, bottom: 4),
              child: Text('Kinds of part-time work',
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700))),
          SizedBox(height: 104, child: ListView(scrollDirection: Axis.horizontal, children: [
            for (final (name, icon, term) in workKinds)
              CategoryTile(name: name, icon: icon, active: kind == term,
                  onTap: () => setState(() => kind = kind == term ? null : term)),
          ])),
          const SizedBox(height: 8),
          Text(kind == null ? 'Jobs near you' : '$kind jobs',
              style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          ...jobs.when(
            loading: () => const [LinearProgressIndicator(), Text('Loading jobs. This can take a while on slow networks.')],
            error: (e, _) => [
              const Text('Could not load jobs. Check your connection.'),
              FilledButton(onPressed: () => ref.invalidate(jobsProvider((q: kind ?? '', category: null, lat: null, lng: null))), child: const Text('Try again')),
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
                onAction: () {
                  ref.read(shellTabProvider.notifier).state = 1;
                  if (context.canPop()) {
                    context.pop();
                  } else {
                    context.go('/');
                  }
                },
              )
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  for (final application in apps)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(application.title,
                                      style: Theme.of(context)
                                          .textTheme
                                          .titleMedium),
                                ),
                                Chip(label: Text(application.statusLabel)),
                              ],
                            ),
                            Text(
                                '${application.pay}\n${application.area}'),
                            if (application.canRespondToOffer) ...[
                              const SizedBox(height: 8),
                              const Text(
                                  'The employer has offered you this job. '
                                  'Accepting shares contact details with '
                                  'both of you.'),
                              const SizedBox(height: 8),
                              Row(
                                children: [
                                  FilledButton(
                                    onPressed: () => _respond(
                                        context, ref, application, true),
                                    child: const Text('Accept offer'),
                                  ),
                                  const SizedBox(width: 8),
                                  OutlinedButton(
                                    onPressed: () => _respond(
                                        context, ref, application, false),
                                    child: const Text('Decline'),
                                  ),
                                ],
                              ),
                            ],
                            if (application.canRevealContact) ...[
                              const SizedBox(height: 8),
                              FilledButton.icon(
                                onPressed: () => showApplicationContact(
                                  context,
                                  ref,
                                  applicationId: application.id,
                                  title: 'Employer contact',
                                ),
                                icon: const Icon(Icons.call_outlined),
                                label: const Text('Call / WhatsApp employer'),
                              ),
                            ],
                            if (application.canMessage) ...[
                              const SizedBox(height: 8),
                              OutlinedButton.icon(
                                onPressed: () => openChatForApplication(
                                    context, ref, application.id),
                                icon: const Icon(Icons.chat_outlined),
                                label: const Text('Message employer'),
                              ),
                            ],
                            if (application.canComplete ||
                                application.canRate)
                              OutcomeRatingActions(
                                key: ValueKey(application.id),
                                applicationId: application.id,
                                status: application.status,
                                isEmployer: false,
                                onChanged: () =>
                                    ref.invalidate(applicationsProvider),
                              ),
                            if (application.canWithdraw)
                              Align(
                                alignment: Alignment.centerRight,
                                child: TextButton(
                                  onPressed: () =>
                                      _withdraw(context, ref, application),
                                  child: const Text('Withdraw application'),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
      ),
    );
  }
}

Future<void> _respond(BuildContext context, WidgetRef ref,
    WorkerApplication application, bool accept) async {
  try {
    await respondToOffer(ref, application.id, accept);
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(accept
              ? 'Offer accepted. You can now contact the employer.'
              : 'Offer declined.')));
    }
  } catch (error) {
    if (context.mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(errorText(error))));
    }
  }
}

Future<void> _withdraw(BuildContext context, WidgetRef ref,
    WorkerApplication application) async {
  try {
    await withdrawApplication(ref, application.id);
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Application withdrawn.')));
    }
  } catch (error) {
    if (context.mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(errorText(error))));
    }
  }
}

/// Screen 8 — saved jobs from GET /api/v1/me/saved-jobs.
class SavedJobsScreen extends ConsumerWidget {
  const SavedJobsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final user = session.valueOrNull;
    final saved = ref.watch(savedJobsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Saved jobs')),
      body: session.isLoading && user == null
          ? const Center(child: CircularProgressIndicator())
          : user == null
              ? StateBlock(
                  icon: Icons.lock_outline,
                  title: 'Sign in to save jobs',
                  text: 'Saved jobs are kept on your account, so they '
                      'are here when you come back.',
                  action: 'Sign in',
                  onAction: () => context.push('/login'),
                )
              : RefreshIndicator(
                  onRefresh: () => ref.refresh(savedJobsProvider.future),
                  child: saved.when(
                    loading: () => ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.all(16),
                      children: const [
                        Center(child: CircularProgressIndicator()),
                        SizedBox(height: 8),
                        Text('Loading saved jobs. This can take a while '
                            'on slow networks.'),
                      ],
                    ),
                    error: (error, _) => StateBlock(
                      icon: Icons.cloud_off_outlined,
                      title: 'Could not load saved jobs',
                      text: errorText(error),
                      action: 'Try again',
                      onAction: () => ref.invalidate(savedJobsProvider),
                    ),
                    data: (list) => list.isEmpty
                        ? StateBlock(
                            icon: Icons.bookmark_outline,
                            title: 'Nothing saved yet',
                            text: 'Tap the bookmark on a job to keep it here.',
                            action: 'Browse jobs',
                            onAction: () {
                              ref.read(shellTabProvider.notifier).state = 1;
                              if (context.canPop()) {
                                context.pop();
                              } else {
                                context.go('/');
                              }
                            },
                          )
                        : ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: const EdgeInsets.all(16),
                            children: [
                              for (final job in list) JobCard(job: job),
                            ],
                          ),
                  ),
                ),
    );
  }
}
