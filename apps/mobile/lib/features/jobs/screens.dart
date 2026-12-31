import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/session.dart';
import '../stub/stub_data.dart';
import '../profiles/screens.dart' show workerApplyReady;
import '../worker/applications.dart';
import '../../services/device_location.dart';
import 'data.dart';

// All copy in one place, ready to move to ARB files for Hindi.
abstract class S {
  static const title = 'Jobs near you', search = 'Search jobs', all = 'All', any = 'Any date';
  static const today = 'Today', week = 'Next 7 days', empty = 'No jobs match. Change the search or filters.';
  static const offline = 'No connection or the network is slow.', failed = 'Could not load jobs.';
  static const retry = 'Try again', slow = 'Loading jobs. This can take a while on slow networks.';
  static const details = 'Job details';
}

class GuestHome extends ConsumerStatefulWidget {
  const GuestHome({super.key});
  @override
  ConsumerState<GuestHome> createState() => _GuestHomeState();
}

class _GuestHomeState extends ConsumerState<GuestHome> {
  JobQuery query = (q: '', category: null, lat: null, lng: null);
  bool locating = false;
  String? locateMsg;

  Future<void> _toggleLocation(bool on) async {
    if (!on) {
      setState(() {
        locateMsg = null;
        query = (q: query.q, category: query.category, lat: null, lng: null);
      });
      return;
    }
    setState(() { locating = true; locateMsg = null; });
    final c = await coarseDeviceLocation((m) => locateMsg = m);
    if (!mounted) return;
    setState(() {
      locating = false;
      if (c != null) {
        locateMsg = 'Showing jobs within 25 km of you.';
        query = (q: query.q, category: query.category, lat: c.lat, lng: c.lng);
      }
    });
  }
  int? days;
  final categories = <String>{};

  bool _inRange(GuestJob j) {
    if (days == null) return true;
    final s = j.startsAt;
    if (s == null) return false;
    final now = DateTime.now();
    final from = DateTime(now.year, now.month, now.day);
    return !s.isBefore(from) && s.isBefore(DateTime(now.year, now.month, now.day + days!));
  }

  @override
  Widget build(BuildContext context) {
    final jobs = ref.watch(jobsProvider(query));
    categories.addAll([for (final j in jobs.valueOrNull ?? <GuestJob>[]) if (j.category.isNotEmpty) j.category]);
    Widget chip(String label, bool on, VoidCallback tap) => Padding(
        padding: const EdgeInsets.only(right: 8),
        child: ChoiceChip(label: Text(label), selected: on, onSelected: (_) => setState(tap)));
    Widget row(List<Widget> chips) => SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: chips));
    return Scaffold(
      appBar: AppBar(title: const Text(S.title), actions: [
        if (ref.watch(sessionProvider).valueOrNull == null)
          TextButton(onPressed: () => context.push('/login'), child: const Text('Sign in', style: TextStyle(color: Colors.white)))
        else
          IconButton(tooltip: 'Sign out', icon: const Icon(Icons.logout), onPressed: () => ref.read(sessionProvider.notifier).signOut()),
      ]),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(jobsProvider(query).future),
        child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.all(16), children: [
          TextField(
            textInputAction: TextInputAction.search,
            decoration: const InputDecoration(hintText: S.search, prefixIcon: Icon(Icons.search)),
            onSubmitted: (v) => setState(() => query = (q: v.trim(), category: query.category, lat: query.lat, lng: query.lng)),
          ),
          row([
            chip(S.all, query.category == null, () => query = (q: query.q, category: null, lat: query.lat, lng: query.lng)),
            for (final c in categories) chip(c, query.category == c, () => query = (q: query.q, category: c, lat: query.lat, lng: query.lng)),
          ]),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Location'),
            subtitle: Text(locateMsg ??
                'Off: browse all areas. On: jobs near you (approximate).'),
            value: query.lat != null,
            onChanged: locating ? null : _toggleLocation,
          ),
          row([
            chip(S.any, days == null, () => days = null),
            chip(S.today, days == 1, () => days = 1),
            chip(S.week, days == 7, () => days = 7),
          ]),
          ...jobs.when(
            skipLoadingOnRefresh: false,
            loading: () => const [LinearProgressIndicator(), Text(S.slow)],
            error: (e, _) => [
              Text(e is DioException && e.response == null ? S.offline : S.failed),
              FilledButton(onPressed: () => ref.invalidate(jobsProvider(query)), child: const Text(S.retry)),
            ],
            data: (list) {
              final shown = list.where(_inRange).toList();
              if (shown.isEmpty) return const [Text(S.empty)];
              return [for (final j in shown) JobCard(job: j)];
            },
          ),
        ]),
      ),
    );
  }
}

class GuestJobDetail extends ConsumerWidget {
  const GuestJobDetail(this.job, {super.key});
  final GuestJob job;
  Future<void> _apply(BuildContext context, WidgetRef ref) async {
    var signedIn = await ref.read(sessionProvider.future) != null;
    if (!signedIn && context.mounted) signedIn = await context.push<bool>('/login') ?? false;
    if (signedIn && context.mounted) {
      if (!await workerApplyReady(ref)) {
        if (!context.mounted) return;
        final ready = await context.push<bool>('/apply-gate') ?? false;
        if (!ready || !context.mounted) return;
      }
      try {
        await applyToJob(ref, job.id);
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Your application was sent.')),
          );
        }
      } on DioException catch (error) {
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(errorText(error))),
          );
        }
      } on StateError catch (error) {
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(error.message.toString())),
          );
        }
      }
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final text = Theme.of(context).textTheme;
    final start = job.startsAt;
    return Scaffold(
      appBar: AppBar(title: const Text(S.details), actions: [
        IconButton(
          tooltip: 'Save job',
          icon: Icon(ref.watch(stubProvider).savedIds.contains(job.id) ? Icons.bookmark : Icons.bookmark_outline),
          onPressed: () => ref.read(stubProvider.notifier).toggleSaved(job.id),
        ),
      ]),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Text(job.title, style: text.headlineSmall),
        Text(job.pay, style: text.titleLarge),
        const SizedBox(height: 12),
        Text(job.place),
        if (start != null) Text(MaterialLocalizations.of(context).formatFullDate(start)),
        if (start != null) Text(TimeOfDay.fromDateTime(start).format(context)),
        const SizedBox(height: 16),
        Text(job.description),
      ]),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: FilledButton(onPressed: () => _apply(context, ref), child: const Text('Apply')),
        ),
      ),
    );
  }
}


/// Job card shared by guest home, dashboard and saved jobs.
class JobCard extends ConsumerWidget {
  const JobCard({super.key, required this.job});
  final GuestJob job;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final saved = ref.watch(stubProvider).savedIds.contains(job.id);
    return Card(
      child: ListTile(
        title: Text(job.title),
        subtitle: Text('${job.pay}\n${job.place}'),
        isThreeLine: true,
        trailing: IconButton(
          tooltip: saved ? 'Remove from saved' : 'Save job',
          icon: Icon(saved ? Icons.bookmark : Icons.bookmark_outline),
          onPressed: () => ref.read(stubProvider.notifier).toggleSaved(job.id),
        ),
        onTap: () => context.push('/job', extra: job),
      ),
    );
  }
}
