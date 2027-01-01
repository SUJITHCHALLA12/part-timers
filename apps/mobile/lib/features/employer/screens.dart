import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../account/messages_earnings.dart' show openChatForApplication;
import '../applications/contact.dart';
import '../applications/outcome.dart';
import '../auth/session.dart';
import '../connects/screens.dart' show ConnectsEntryCard;
import '../profiles/screens.dart' show PhotoAvatar, employerPostReady;
import '../roles.dart';
import '../stub/stub_data.dart' show StateBlock;
import '../../services/device_location.dart';
import 'data.dart';

/// The employer's own jobs from GET /api/v1/employer/jobs.
/// Empty while signed out or still worker-only; those states are shown
/// by the screens instead of calling an endpoint that would refuse.
final employerJobsProvider =
    FutureProvider.autoDispose<List<EmployerJob>>((ref) async {
  final user = await ref.watch(sessionProvider.future);
  if (user == null || isWorkerOnlyRole(user.role)) return const [];
  final response = await ref
      .read(sessionProvider.notifier)
      .getAuthed<Map<String, dynamic>>('/api/v1/employer/jobs');
  return parseEmployerJobs(response.data);
});

/// Applicants for one job from GET /api/v1/jobs/:jobId/applications.
final jobApplicantsProvider = FutureProvider.autoDispose
    .family<List<JobApplicant>, String>((ref, jobId) async {
  final user = await ref.watch(sessionProvider.future);
  if (user == null || isWorkerOnlyRole(user.role)) return const [];
  final response = await ref
      .read(sessionProvider.notifier)
      .getAuthed<Map<String, dynamic>>('/api/v1/jobs/$jobId/applications');
  return parseJobApplicants(response.data);
});

/// Employer endpoints need the employer role. A worker account switches
/// to "both" (find work + hire help), then tokens rotate so the new
/// access token carries the updated role. Same flow as posting a job.
Future<void> ensureEmployerRole(WidgetRef ref) async {
  final user = ref.read(sessionProvider).valueOrNull;
  if (user == null) throw StateError('Sign in to continue.');
  if (!isWorkerOnlyRole(user.role)) return;
  final notifier = ref.read(sessionProvider.notifier);
  await notifier.patchAuthed('/api/v1/profile/me', data: {'role': 'both'});
  if (!await notifier.refreshSession()) {
    throw StateError('Session expired. Sign in again.');
  }
}

String _date(DateTime value) => '${value.day}/${value.month}/${value.year}';

String _hhmm(TimeOfDay? t) => t == null
    ? ''
    : '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

TimeOfDay? _shiftTimeOfDay(String? value) {
  final parts = value?.split(':') ?? const [];
  if (parts.length != 2) return null;
  final hour = int.tryParse(parts[0]);
  final minute = int.tryParse(parts[1]);
  if (hour == null || minute == null || hour > 23 || minute > 59) return null;
  return TimeOfDay(hour: hour, minute: minute);
}

class _SignInPrompt extends StatelessWidget {
  const _SignInPrompt({required this.text});
  final String text;
  @override
  Widget build(BuildContext context) => Card(
        child: ListTile(
          leading: const Icon(Icons.lock_outline),
          title: const Text('Sign in as a client'),
          subtitle: Text(text),
          trailing: FilledButton(
            onPressed: () => context.push('/login'),
            child: const Text('Sign in'),
          ),
        ),
      );
}

/// Shown to worker-only accounts: hiring is opt-in, never switched on
/// just by opening a screen.
class _EnableHiring extends ConsumerStatefulWidget {
  const _EnableHiring();
  @override
  ConsumerState<_EnableHiring> createState() => _EnableHiringState();
}

class _EnableHiringState extends ConsumerState<_EnableHiring> {
  bool _busy = false;
  String? _error;

  Future<void> _enable() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ensureEmployerRole(ref);
      ref.invalidate(employerJobsProvider);
    } catch (e) {
      if (mounted) {
        setState(() => _error = e is StateError ? e.message : errorText(e));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Start hiring as a client', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 8),
              const Text(
                'Your account is set to find work. Turn on hiring to post '
                'jobs and review applicants — you keep finding work too.',
              ),
              if (_error != null) ...[
                const SizedBox(height: 8),
                Text(_error!,
                    style: TextStyle(color: Theme.of(context).colorScheme.error)),
              ],
              const SizedBox(height: 12),
              FilledButton(
                onPressed: _busy ? null : _enable,
                child: _busy
                    ? const SizedBox(
                        width: 20, height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2))
                    : const Text('Turn on hiring'),
              ),
            ],
          ),
        ),
      );
}

/// Client dashboard: the hiring side, distinct from the worker
/// dashboard (job feed / applications / saved). Post counts come from
/// GET /api/v1/employer/jobs; connects, coins and the client list live
/// on /connects and /clients. Worker-only accounts get the opt-in
/// "turn on hiring" prompt instead of client data.
typedef ClientDashboard = EmployerDashboard;

class EmployerDashboard extends ConsumerWidget {
  const EmployerDashboard({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final user = session.valueOrNull;
    final jobs = ref.watch(employerJobsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Part-Timers · Client')),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(employerJobsProvider.future),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          children: [
            if (session.isLoading && user == null)
              const Center(child: CircularProgressIndicator())
            else if (user == null)
              const _SignInPrompt(
                  text: 'Your posts and applicants are tied to your account.')
            else if (isWorkerOnlyRole(user.role))
              const _EnableHiring()
            else
              _counts(context, ref, jobs),
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: () => context.push('/post-job'),
              icon: const Icon(Icons.add),
              label: const Text('Post a part-time job'),
            ),
            const SizedBox(height: 12),
            Card(
              child: ListTile(
                leading: const Icon(Icons.list_alt_outlined),
                title: const Text('My posted jobs'),
                subtitle: const Text('Status, applicants, close a post'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.push('/my-posts'),
              ),
            ),
            Card(
              child: ListTile(
                leading: const Icon(Icons.people_outline),
                title: const Text('Applicants'),
                subtitle: const Text('Review workers who applied to your jobs'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.push('/applicants'),
              ),
            ),
            if (user != null && !isWorkerOnlyRole(user.role)) ...[
              const ConnectsEntryCard(),
              Card(
                child: ListTile(
                  leading: const Icon(Icons.handshake_outlined),
                  title: const Text('Clients'),
                  subtitle: const Text('See clients and send connects'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => context.push('/clients'),
                ),
              ),
            ],
            const SizedBox(height: 8),
            const Text(
              'Workers see only your area and approximate distance. '
              'Phone numbers and exact address are shared only after the worker accepts your offer.',
            ),
          ],
        ),
      ),
    );
  }

  Widget _counts(BuildContext context, WidgetRef ref,
      AsyncValue<List<EmployerJob>> jobs) {
    return jobs.when(
      loading: () => const Column(children: [
        Center(child: CircularProgressIndicator()),
        SizedBox(height: 8),
        Text('Loading your posts. This can take a while on slow networks.'),
      ]),
      error: (error, _) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Could not load your posts. ${errorText(error)}'),
          const SizedBox(height: 8),
          FilledButton(
            onPressed: () => ref.invalidate(employerJobsProvider),
            child: const Text('Try again'),
          ),
        ],
      ),
      data: (list) {
        final stats = employerStats(list);
        return Column(children: [
          Row(children: [
            Expanded(
              child: Card(
                child: ListTile(
                  title: Text('${stats.openPosts}',
                      style: Theme.of(context).textTheme.headlineSmall),
                  subtitle: const Text('Open posts'),
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Card(
                child: ListTile(
                  title: Text('${stats.totalApplicants}',
                      style: Theme.of(context).textTheme.headlineSmall),
                  subtitle: const Text('Applicants'),
                ),
              ),
            ),
          ]),
          if (list.isEmpty) ...[
            const SizedBox(height: 12),
            const Text(
                'No jobs posted yet. Post one and nearby workers can apply.'),
          ],
        ]);
      },
    );
  }
}

/// Screen 10 — post a job, connected to POST /api/v1/jobs.
class PostJobScreen extends ConsumerStatefulWidget {
  const PostJobScreen({super.key});
  @override
  ConsumerState<PostJobScreen> createState() => _PostJobState();
}

class _PostJobState extends ConsumerState<PostJobScreen> {
  final title = TextEditingController(), pay = TextEditingController(), area = TextEditingController(),
      when = TextEditingController(), desc = TextEditingController(),
      lat = TextEditingController(), lng = TextEditingController();
  String category = 'Shop helper', period = 'hour', payTiming = 'daily';
  TimeOfDay? shiftStart, shiftEnd;
  int headcount = 1;
  String? error;
  bool preview = false, posting = false;
  bool locOn = false, locBusy = false;
  String? locMsg;

  Future<void> _toggleLocation(bool on) async {
    if (!on) {
      setState(() { locOn = false; locMsg = null; lat.clear(); lng.clear(); });
      return;
    }
    setState(() { locBusy = true; locMsg = null; });
    final c = await coarseDeviceLocation((m) => locMsg = m);
    if (!mounted) return;
    setState(() {
      locBusy = false;
      if (c != null) {
        locOn = true;
        lat.text = c.lat.toStringAsFixed(3);
        lng.text = c.lng.toStringAsFixed(3);
        locMsg = 'Job location set from this phone (approximate). '
            'Workers see area + distance only.';
      }
    });
  }

  @override
  void dispose() {
    for (final c in [title, pay, area, when, desc, lat, lng]) {
      c.dispose();
    }
    super.dispose();
  }

  PostJobInput get _input => PostJobInput(
        title: title.text, category: category, description: desc.text,
        payRupees: pay.text, payPeriod: period, area: area.text,
        latText: lat.text, lngText: lng.text, headcount: headcount,
        whenText: when.text,
        shiftStartTime: _hhmm(shiftStart), shiftEndTime: _hhmm(shiftEnd),
        payTiming: payTiming,
      );

  Future<void> _pickShift(bool start) async {
    final picked = await showTimePicker(
      context: context,
      initialTime: (start ? shiftStart : shiftEnd) ??
          TimeOfDay(hour: start ? 9 : 17, minute: 0),
    );
    if (picked != null && mounted) {
      setState(() => start ? shiftStart = picked : shiftEnd = picked);
    }
  }

  Future<void> _post() async {
    final problem = _input.problem;
    if (problem != null) {
      setState(() => error = problem);
      return;
    }
    final session = ref.read(sessionProvider);
    final user = session.valueOrNull;
    if (user == null) {
      setState(() => error = 'Sign in to post a job.');
      return;
    }
    if (!await employerPostReady(ref)) {
      if (!mounted) return;
      final ready = await context.push<bool>('/post-gate') ?? false;
      if (!ready || !mounted) return;
    }
    setState(() { posting = true; error = null; });
    try {
      final notifier = ref.read(sessionProvider.notifier);
      if (isWorkerOnlyRole(user.role)) {
        // Posting needs the employer role; switch this account to "both"
        // (find work + hire help), then rotate tokens so the new access
        // token carries the updated role.
        await notifier.patchAuthed('/api/v1/profile/me', data: {'role': 'both'});
        if (!await notifier.refreshSession()) {
          throw StateError('Session expired. Sign in again to post.');
        }
      }
      await notifier.postAuthed('/api/v1/jobs', data: _input.toJson());
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Job posted. Nearby workers can now apply.')));
      context.pop();
    } catch (e) {
      if (!mounted) return;
      setState(() => error = e is StateError ? e.message : errorText(e));
    } finally {
      if (mounted) setState(() => posting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final signedIn = ref.watch(sessionProvider).valueOrNull != null;
    return Scaffold(
      appBar: AppBar(title: const Text('Post a job')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (!signedIn) ...[
          Card(child: ListTile(
            leading: const Icon(Icons.lock_outline),
            title: const Text('Sign in to post'),
            subtitle: const Text('Posting a job needs your account so workers can reach you after hiring.'),
            trailing: FilledButton(onPressed: () => context.push('/login'), child: const Text('Sign in')),
          )),
          const SizedBox(height: 12),
        ],
        TextField(controller: title, decoration: const InputDecoration(labelText: 'Job title, e.g. Cafe helper, weekends')),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          initialValue: category,
          decoration: const InputDecoration(labelText: 'Category'),
          items: [for (final c in const ['Shop helper', 'Cafe', 'Delivery', 'Tutoring', 'Cleaning', 'Events', 'Office help', 'Other']) DropdownMenuItem(value: c, child: Text(c))],
          onChanged: (v) => setState(() => category = v ?? category),
        ),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(child: TextField(controller: pay, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Pay (₹)'))),
          const SizedBox(width: 12),
          Expanded(child: DropdownButtonFormField<String>(
            initialValue: period,
            decoration: const InputDecoration(labelText: 'Per'),
            items: [for (final p in const ['hour', 'day', 'shift', 'month']) DropdownMenuItem(value: p, child: Text(p))],
            onChanged: (v) => setState(() => period = v ?? period),
          )),
        ]),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(child: OutlinedButton(
            onPressed: () => _pickShift(true),
            child: Text(shiftStart == null ? 'Shift starts' : 'Starts ${shiftStart!.format(context)}'),
          )),
          const SizedBox(width: 12),
          Expanded(child: OutlinedButton(
            onPressed: () => _pickShift(false),
            child: Text(shiftEnd == null ? 'Shift ends' : 'Ends ${shiftEnd!.format(context)}'),
          )),
        ]),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          initialValue: payTiming,
          decoration: const InputDecoration(labelText: 'Pay timing'),
          items: const [
            DropdownMenuItem(value: 'end_of_shift', child: Text('At end of shift')),
            DropdownMenuItem(value: 'daily', child: Text('Daily')),
            DropdownMenuItem(value: 'weekly', child: Text('Weekly')),
            DropdownMenuItem(value: 'monthly', child: Text('Monthly')),
            DropdownMenuItem(value: 'on_completion', child: Text('On completion')),
          ],
          onChanged: (v) => setState(() => payTiming = v ?? payTiming),
        ),
        const SizedBox(height: 12),
        TextField(controller: when, decoration: const InputDecoration(labelText: 'When, e.g. Sat-Sun 10am-4pm')),
        const SizedBox(height: 12),
        TextField(controller: area, decoration: const InputDecoration(labelText: 'Area (workers see area only, not exact address)')),
        const SizedBox(height: 12),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text("Use this phone's location for the job"),
          subtitle: Text(locMsg ??
              'Off: type coordinates below. On: approximate location only.'),
          value: locOn,
          onChanged: locBusy ? null : _toggleLocation,
        ),
        Row(children: [
          Expanded(child: TextField(controller: lat, keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true), decoration: const InputDecoration(labelText: 'Latitude', hintText: '14.6819'))),
          const SizedBox(width: 12),
          Expanded(child: TextField(controller: lng, keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true), decoration: const InputDecoration(labelText: 'Longitude', hintText: '77.6006'))),
        ]),
        const SizedBox(height: 4),
        const Text('Job location for nearby matching. Long-press the spot in Google Maps to copy coordinates. Workers see approximate distance, not the exact pin.'),
        const SizedBox(height: 12),
        Row(children: [
          const Text('Workers needed'),
          const Spacer(),
          IconButton(onPressed: headcount > 1 ? () => setState(() => headcount--) : null, icon: const Icon(Icons.remove_circle_outline)),
          Text('$headcount'),
          IconButton(onPressed: headcount < 100 ? () => setState(() => headcount++) : null, icon: const Icon(Icons.add_circle_outline)),
        ]),
        TextField(controller: desc, maxLines: 4, decoration: const InputDecoration(labelText: 'About the work')),
        if (error != null) ...[const SizedBox(height: 12), Text(error!, style: TextStyle(color: Theme.of(context).colorScheme.error))],
        const SizedBox(height: 16),
        OutlinedButton(onPressed: () => setState(() => preview = !preview), child: Text(preview ? 'Hide preview' : 'Preview as workers see it')),
        if (preview) ...[
          const SizedBox(height: 12),
          Card(child: ListTile(
            title: Text(title.text.trim().isEmpty ? 'Your job title' : title.text.trim()),
            subtitle: Text('₹${pay.text.trim().isEmpty ? '—' : pay.text.trim()} / $period\n${area.text.trim().isEmpty ? 'Your area' : area.text.trim()} · $category · $headcount needed'),
            isThreeLine: true,
          )),
          const Text('No phone number or exact address is shown to workers.'),
        ],
        const SizedBox(height: 16),
        FilledButton(
          onPressed: posting ? null : _post,
          child: posting
              ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
              : const Text('Post job'),
        ),
      ]),
    );
  }
}

/// Screen 11 — my posted jobs from GET /api/v1/employer/jobs.
/// Tap a job to review its applicants; closing goes through
/// PATCH /api/v1/jobs/:jobId/status, editing an open job through
/// PATCH /api/v1/jobs/:jobId, and reposting a closed/filled job
/// through POST /api/v1/jobs/:jobId/repost.
class MyPostsScreen extends ConsumerWidget {
  const MyPostsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final user = session.valueOrNull;
    final jobs = ref.watch(employerJobsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('My posted jobs')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => context.push('/post-job'),
        icon: const Icon(Icons.add),
        label: const Text('Post job'),
      ),
      body: _body(context, ref, session.isLoading, user, jobs),
    );
  }

  Widget _body(BuildContext context, WidgetRef ref, bool sessionLoading,
      User? user, AsyncValue<List<EmployerJob>> jobs) {
    if (sessionLoading && user == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (user == null) {
      return ListView(padding: const EdgeInsets.all(16), children: const [
        _SignInPrompt(text: 'Sign in to see the jobs you posted.'),
      ]);
    }
    if (isWorkerOnlyRole(user.role)) {
      return ListView(padding: const EdgeInsets.all(16), children: const [
        _EnableHiring(),
      ]);
    }
    return RefreshIndicator(
      onRefresh: () => ref.refresh(employerJobsProvider.future),
      child: jobs.when(
        loading: () => ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          children: const [
            Center(child: CircularProgressIndicator()),
            SizedBox(height: 8),
            Text('Loading your jobs. This can take a while on slow networks.'),
          ],
        ),
        error: (error, _) => StateBlock(
          icon: Icons.cloud_off_outlined,
          title: 'Could not load your jobs',
          text: errorText(error),
          action: 'Try again',
          onAction: () => ref.invalidate(employerJobsProvider),
        ),
        data: (list) => list.isEmpty
            ? StateBlock(
                icon: Icons.work_outline,
                title: 'No jobs posted yet',
                text: 'Post a part-time job and nearby workers can apply.',
                action: 'Post a job',
                onAction: () => context.push('/post-job'),
              )
            : ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(16),
                children: [
                  for (final job in list)
                    Card(
                      child: ListTile(
                        title: Text(job.title),
                        subtitle: Text(
                          '${job.pay} · ${job.area}\n'
                          '${job.applicantCount} applicants · '
                          '${job.headcount} needed · ${job.statusLabel}',
                        ),
                        isThreeLine: true,
                        trailing: PopupMenuButton<String>(
                          onSelected: (value) {
                            if (value == 'applicants') {
                              context.push('/applicants/${job.id}', extra: job);
                            } else if (value == 'close') {
                              _closeJob(context, ref, job);
                            } else if (value == 'edit') {
                              _editJob(context, ref, job);
                            } else if (value == 'repost') {
                              _repostJob(context, ref, job);
                            }
                          },
                          itemBuilder: (_) => [
                            const PopupMenuItem(
                                value: 'applicants', child: Text('View applicants')),
                            if (job.isOpen) ...[
                              const PopupMenuItem(
                                  value: 'edit', child: Text('Edit job')),
                              const PopupMenuItem(
                                  value: 'close', child: Text('Close post')),
                            ] else
                              const PopupMenuItem(
                                  value: 'repost', child: Text('Repost job')),
                          ],
                        ),
                        onTap: () =>
                            context.push('/applicants/${job.id}', extra: job),
                      ),
                    ),
                ],
              ),
      ),
    );
  }

  Future<void> _closeJob(
      BuildContext context, WidgetRef ref, EmployerJob job) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Close this post?'),
        content: Text(
            '"${job.title}" will stop accepting applications. '
            'Applicants you already hired keep their contact details.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Keep open')),
          FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Close post')),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    try {
      await ref.read(sessionProvider.notifier).patchAuthed(
            '/api/v1/jobs/${job.id}/status',
            data: {'status': 'closed'},
          );
      ref.invalidate(employerJobsProvider);
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Post closed.')));
      }
    } catch (error) {
      // No fake success: the list keeps the server state, error is shown.
      ref.invalidate(employerJobsProvider);
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(error))));
      }
    }
  }

  Future<void> _editJob(
      BuildContext context, WidgetRef ref, EmployerJob job) async {
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => _EditJobDialog(job: job),
    );
    if (saved == true) ref.invalidate(employerJobsProvider);
  }

  Future<void> _repostJob(
      BuildContext context, WidgetRef ref, EmployerJob job) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Repost this job?'),
        content: Text(
            '"${job.title}" will be posted again as a new open job. '
            'Past applicants do not carry over.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Cancel')),
          FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Repost job')),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    try {
      await ref
          .read(sessionProvider.notifier)
          .postAuthed('/api/v1/jobs/${job.id}/repost');
      ref.invalidate(employerJobsProvider);
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
            content: Text('Job reposted. Nearby workers can apply.')));
      }
    } catch (error) {
      ref.invalidate(employerJobsProvider);
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(error))));
      }
    }
  }
}

/// Edit form for an open job (PATCH /api/v1/jobs/:jobId). Location is
/// not collected here, so the saved point stays as it is.
class _EditJobDialog extends ConsumerStatefulWidget {
  const _EditJobDialog({required this.job});
  final EmployerJob job;
  @override
  ConsumerState<_EditJobDialog> createState() => _EditJobDialogState();
}

class _EditJobDialogState extends ConsumerState<_EditJobDialog> {
  late final title = TextEditingController(text: widget.job.title);
  late final pay = TextEditingController(
      text: widget.job.payAmountPaise % 100 == 0
          ? '${widget.job.payAmountPaise ~/ 100}'
          : (widget.job.payAmountPaise / 100).toStringAsFixed(2));
  late final area = TextEditingController(text: widget.job.area);
  late final desc = TextEditingController(text: widget.job.description);
  late String category = widget.job.category;
  late String period = widget.job.payPeriod;
  late int headcount = widget.job.headcount;
  // Prefilled from the job; null/'' on jobs posted before
  // shift/pay-timing existed (see EditJobInput for the rules).
  late TimeOfDay? shiftStart = _shiftTimeOfDay(widget.job.shiftStartTime);
  late TimeOfDay? shiftEnd = _shiftTimeOfDay(widget.job.shiftEndTime);
  late String payTiming = widget.job.payTiming ?? '';
  String? error;
  bool saving = false;

  @override
  void dispose() {
    for (final c in [title, pay, area, desc]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _pickShift(bool start) async {
    final picked = await showTimePicker(
      context: context,
      initialTime: (start ? shiftStart : shiftEnd) ??
          TimeOfDay(hour: start ? 9 : 17, minute: 0),
    );
    if (picked != null && mounted) {
      setState(() => start ? shiftStart = picked : shiftEnd = picked);
    }
  }

  Future<void> _save() async {
    final input = EditJobInput(
      title: title.text,
      category: category,
      description: desc.text,
      payRupees: pay.text,
      payPeriod: period,
      headcount: headcount,
      shiftStartTime: _hhmm(shiftStart),
      shiftEndTime: _hhmm(shiftEnd),
      payTiming: payTiming,
    );
    final problem = input.problem;
    if (problem != null) {
      setState(() => error = problem);
      return;
    }
    setState(() {
      saving = true;
      error = null;
    });
    try {
      await ref.read(sessionProvider.notifier).patchAuthed(
            '/api/v1/jobs/${widget.job.id}',
            data: input.toJson(),
          );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Job updated.')));
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final categories = <String>{
      category,
      'shop_helper',
      'cooking',
      'delivery',
      'tutoring',
      'cleaning',
      'event',
      'driving',
      'care',
      'farm',
      'construction',
      'other',
    }.toList();
    return AlertDialog(
      title: const Text('Edit job'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
                controller: title,
                decoration: const InputDecoration(labelText: 'Job title')),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: category,
              decoration: const InputDecoration(labelText: 'Category'),
              items: [
                for (final c in categories)
                  DropdownMenuItem(value: c, child: Text(c)),
              ],
              onChanged: (v) => setState(() => category = v ?? category),
            ),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(
                child: TextField(
                  controller: pay,
                  keyboardType: const TextInputType.numberWithOptions(
                      decimal: true),
                  decoration: const InputDecoration(labelText: 'Pay (₹)'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: DropdownButtonFormField<String>(
                  initialValue: period,
                  decoration: const InputDecoration(labelText: 'Per'),
                  items: [
                    for (final p in const ['hour', 'day', 'shift', 'month'])
                      DropdownMenuItem(value: p, child: Text(p)),
                  ],
                  onChanged: (v) => setState(() => period = v ?? period),
                ),
              ),
            ]),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(child: OutlinedButton(
                onPressed: () => _pickShift(true),
                child: Text(shiftStart == null ? 'Shift starts' : 'Starts ${shiftStart!.format(context)}'),
              )),
              const SizedBox(width: 12),
              Expanded(child: OutlinedButton(
                onPressed: () => _pickShift(false),
                child: Text(shiftEnd == null ? 'Shift ends' : 'Ends ${shiftEnd!.format(context)}'),
              )),
            ]),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: payTiming,
              decoration: const InputDecoration(labelText: 'Pay timing'),
              items: [
                if (widget.job.payTiming == null)
                  const DropdownMenuItem(value: '', child: Text('Not set yet')),
                const DropdownMenuItem(value: 'end_of_shift', child: Text('At end of shift')),
                const DropdownMenuItem(value: 'daily', child: Text('Daily')),
                const DropdownMenuItem(value: 'weekly', child: Text('Weekly')),
                const DropdownMenuItem(value: 'monthly', child: Text('Monthly')),
                const DropdownMenuItem(value: 'on_completion', child: Text('On completion')),
              ],
              onChanged: (v) => setState(() => payTiming = v ?? payTiming),
            ),
            if (widget.job.shiftStartTime == null || widget.job.payTiming == null) ...[
              const SizedBox(height: 8),
              const Text(
                'Add the shift time and pay timing so workers know when '
                'they work and when they are paid. Leave them blank only '
                'if you are not ready to set them yet.',
              ),
            ],
            const SizedBox(height: 12),
            TextField(
              controller: area,
              readOnly: true,
              decoration: const InputDecoration(
                labelText: 'Area',
                helperText: 'Area and location cannot be changed here, '
                    'so nearby matching stays correct. Post a new job '
                    'to move it.',
              ),
            ),
            const SizedBox(height: 12),
            Row(children: [
              const Text('Workers needed'),
              const Spacer(),
              IconButton(
                onPressed: headcount > 1
                    ? () => setState(() => headcount--)
                    : null,
                icon: const Icon(Icons.remove_circle_outline),
              ),
              Text('$headcount'),
              IconButton(
                onPressed: headcount < 100
                    ? () => setState(() => headcount++)
                    : null,
                icon: const Icon(Icons.add_circle_outline),
              ),
            ]),
            TextField(
              controller: desc,
              maxLines: 4,
              decoration: const InputDecoration(labelText: 'About the work'),
            ),
            if (error != null) ...[
              const SizedBox(height: 12),
              Text(error!,
                  style:
                      TextStyle(color: Theme.of(context).colorScheme.error)),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(
            onPressed: saving ? null : () => Navigator.pop(context, false),
            child: const Text('Cancel')),
        FilledButton(
          onPressed: saving ? null : _save,
          child: saving
              ? const SizedBox(
                  width: 20,
                  height: 20,
                  child: CircularProgressIndicator(strokeWidth: 2))
              : const Text('Save changes'),
        ),
      ],
    );
  }
}

/// Screen 12 — applicants. Without a job id this is a picker over the
/// employer's own jobs; with one it lists that job's applicants from
/// GET /api/v1/jobs/:jobId/applications. Name and area only: no phone
/// or exact address before an accepted offer, and no distance/rating (the API does
/// not provide them yet).
class ApplicantsScreen extends ConsumerStatefulWidget {
  const ApplicantsScreen({super.key, this.jobId, this.jobTitle});
  final String? jobId;
  final String? jobTitle;
  @override
  ConsumerState<ApplicantsScreen> createState() => _ApplicantsState();
}

class _ApplicantsState extends ConsumerState<ApplicantsScreen> {
  final Set<String> _busy = {};

  Future<void> _act(JobApplicant applicant, String status) async {
    setState(() => _busy.add(applicant.id));
    try {
      await ref.read(sessionProvider.notifier).patchAuthed(
            '/api/v1/applications/${applicant.id}/status',
            data: {'status': status},
          );
      ref.invalidate(jobApplicantsProvider(widget.jobId!));
      ref.invalidate(employerJobsProvider);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text('${applicant.displayName}: ${applicantStatusLabel(status)}')));
      }
    } catch (error) {
      // Server refused (e.g. job filled): resync and show its message.
      ref.invalidate(jobApplicantsProvider(widget.jobId!));
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(error))));
      }
    } finally {
      if (mounted) setState(() => _busy.remove(applicant.id));
    }
  }

  Future<void> _revealContact(JobApplicant applicant) async {
    setState(() => _busy.add(applicant.id));
    try {
      await showApplicationContact(context, ref,
          applicationId: applicant.id, title: applicant.displayName);
    } finally {
      if (mounted) setState(() => _busy.remove(applicant.id));
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    final user = session.valueOrNull;
    final jobId = widget.jobId;
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.jobTitle == null
            ? 'Applicants'
            : 'Applicants · ${widget.jobTitle}'),
      ),
      body: _body(session.isLoading, user, jobId),
    );
  }

  Widget _body(bool sessionLoading, User? user, String? jobId) {
    if (sessionLoading && user == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (user == null) {
      return ListView(padding: const EdgeInsets.all(16), children: const [
        _SignInPrompt(text: 'Sign in to review applicants for your jobs.'),
      ]);
    }
    if (isWorkerOnlyRole(user.role)) {
      return ListView(padding: const EdgeInsets.all(16), children: const [
        _EnableHiring(),
      ]);
    }
    return jobId == null ? _jobPicker() : _applicantList(jobId);
  }

  Widget _jobPicker() {
    final jobs = ref.watch(employerJobsProvider);
    return RefreshIndicator(
      onRefresh: () => ref.refresh(employerJobsProvider.future),
      child: jobs.when(
        loading: () => ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          children: const [Center(child: CircularProgressIndicator())],
        ),
        error: (error, _) => StateBlock(
          icon: Icons.cloud_off_outlined,
          title: 'Could not load your jobs',
          text: errorText(error),
          action: 'Try again',
          onAction: () => ref.invalidate(employerJobsProvider),
        ),
        data: (list) => list.isEmpty
            ? StateBlock(
                icon: Icons.work_outline,
                title: 'No jobs posted yet',
                text: 'Post a job first; its applicants will appear here.',
                action: 'Post a job',
                onAction: () => context.push('/post-job'),
              )
            : ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(16),
                children: [
                  const Text('Pick a job to review its applicants.'),
                  const SizedBox(height: 12),
                  for (final job in list)
                    Card(
                      child: ListTile(
                        title: Text(job.title),
                        subtitle: Text(
                            '${job.applicantCount} applicants · ${job.statusLabel}'),
                        trailing: const Icon(Icons.chevron_right),
                        onTap: () =>
                            context.push('/applicants/${job.id}', extra: job),
                      ),
                    ),
                ],
              ),
      ),
    );
  }

  Widget _applicantList(String jobId) {
    final applicants = ref.watch(jobApplicantsProvider(jobId));
    return RefreshIndicator(
      onRefresh: () => ref.refresh(jobApplicantsProvider(jobId).future),
      child: applicants.when(
        loading: () => ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          children: const [
            Center(child: CircularProgressIndicator()),
            SizedBox(height: 8),
            Text('Loading applicants. This can take a while on slow networks.'),
          ],
        ),
        error: (error, _) => StateBlock(
          icon: Icons.cloud_off_outlined,
          title: 'Could not load applicants',
          text: errorText(error),
          action: 'Try again',
          onAction: () => ref.invalidate(jobApplicantsProvider(jobId)),
        ),
        data: (list) => list.isEmpty
            ? const StateBlock(
                icon: Icons.people_outline,
                title: 'No applicants yet',
                text: 'Workers who apply to this job will appear here.',
              )
            : ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                padding: const EdgeInsets.all(16),
                children: [
                  for (final applicant in list) _applicantCard(applicant),
                  const SizedBox(height: 8),
                  const Text(
                      'Contact details are shared only after the worker accepts your offer.'),
                ],
              ),
      ),
    );
  }

  Widget _applicantCard(JobApplicant applicant) {
    final busy = _busy.contains(applicant.id);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                PhotoAvatar(
                    photoUrl: applicant.workerPhotoUrl,
                    name: applicant.workerName,
                    radius: 20),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(applicant.displayName,
                          style: Theme.of(context).textTheme.titleMedium),
                      Text(
                        '${applicant.displayArea} · ${applicant.statusLabel}\n'
                        'Applied ${_date(applicant.createdAt)}',
                      ),
                    ],
                  ),
                ),
                if (busy)
                  const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(strokeWidth: 2))
                else
                  PopupMenuButton<String>(
                    onSelected: (value) {
                      if (value == 'profile') {
                        context.push('/applicant-profile/${applicant.id}');
                      } else if (value == 'contact') {
                        _revealContact(applicant);
                      } else if (value == 'message') {
                        openChatForApplication(context, ref, applicant.id);
                      } else {
                        _act(applicant, value);
                      }
                    },
                    itemBuilder: (_) => [
                      const PopupMenuItem(
                          value: 'profile', child: Text('View profile')),
                      if (applicant.canShortlist)
                        const PopupMenuItem(
                            value: 'shortlisted', child: Text('Shortlist')),
                      if (applicant.canOffer)
                        const PopupMenuItem(
                            value: 'offered', child: Text('Send offer')),
                      if (applicant.canReject)
                        PopupMenuItem(
                            value: 'rejected',
                            child: Text(applicant.status == 'offered'
                                ? 'Withdraw offer'
                                : 'Reject')),
                      if (applicant.canRevealContact)
                        const PopupMenuItem(
                            value: 'contact', child: Text('Show contact')),
                      if (applicant.canMessage)
                        const PopupMenuItem(
                            value: 'message', child: Text('Message')),
                    ],
                  ),
              ],
            ),
            if (applicant.canComplete || applicant.canRate)
              OutcomeRatingActions(
                key: ValueKey(applicant.id),
                applicationId: applicant.id,
                status: applicant.status,
                isEmployer: true,
                onChanged: () {
                  if (widget.jobId != null) {
                    ref.invalidate(jobApplicantsProvider(widget.jobId!));
                  }
                  ref.invalidate(employerJobsProvider);
                },
              ),
          ],
        ),
      ),
    );
  }
}
