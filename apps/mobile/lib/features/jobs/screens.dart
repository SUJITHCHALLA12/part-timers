import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/session.dart';
import '../profiles/screens.dart' show workerApplyReady;
import '../worker/applications.dart';
import '../../services/device_location.dart';
import 'data.dart';
import 'saved.dart';

// All copy in one place, ready to move to ARB files for Hindi.
abstract class S {
  static const title = 'Jobs near you', search = 'Search jobs', all = 'All', any = 'Any date';
  static const today = 'Today', week = 'Next 7 days', empty = 'No jobs match. Change the search or filters.';
  static const offline = 'No connection or the network is slow.', failed = 'Could not load jobs.';
  static const retry = 'Try again', slow = 'Loading jobs. This can take a while on slow networks.';
  static const details = 'Job details';
}


// Flipkart-style category slider data: icon tile, name below.
const workKinds = <(String, IconData, String?)>[
  ('All', Icons.grid_view, null),
  ('Delivery', Icons.delivery_dining, 'Delivery'),
  ('Shop helper', Icons.storefront, 'Shop helper'),
  ('Café staff', Icons.coffee, 'Café'),
  ('Cleaning', Icons.cleaning_services, 'Cleaning'),
  ('Cooking', Icons.restaurant, 'Cooking'),
  ('Tutoring', Icons.menu_book, 'Tutoring'),
  ('Event help', Icons.celebration, 'Event'),
  ('Driving', Icons.directions_car, 'Driving'),
  ('Packing', Icons.inventory_2, 'Packing'),
  ('Farm work', Icons.agriculture, 'Farm'),
  ('Construction', Icons.construction, 'Construction'),
  ('Household', Icons.home, 'Household'),
  ('Office', Icons.business, 'Office'),
];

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
  String? kind;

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
          Autocomplete<String>(
            optionsBuilder: (value) {
              final text = value.text.trim().toLowerCase();
              const suggestions = [
                'Delivery', 'Shop helper', 'Café staff', 'Cleaning',
                'Cooking', 'Tutoring', 'Event help', 'Driving', 'Packing',
                'Farm work', 'Construction', 'Household', 'Office',
                'Cashier', 'Waiter', 'Data entry', 'Sales',
                'Security guard', 'Tailoring', 'Electrician',
              ];
              if (text.isEmpty) return const Iterable<String>.empty();
              return suggestions.where(
                  (s) => s.toLowerCase().contains(text));
            },
            onSelected: (v) => setState(() => query =
                (q: v, category: query.category, lat: query.lat, lng: query.lng)),
            fieldViewBuilder: (context, controller, focusNode, onSubmitted) =>
                TextField(
              controller: controller,
              focusNode: focusNode,
              textInputAction: TextInputAction.search,
              decoration: const InputDecoration(
                  hintText: S.search, prefixIcon: Icon(Icons.search)),
              onSubmitted: (v) => setState(() => query = (
                  q: v.trim(),
                  category: query.category,
                  lat: query.lat,
                  lng: query.lng)),
            ),
          ),
          const Padding(padding: EdgeInsets.only(top: 12, bottom: 4),
              child: Text('Kinds of part-time work', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700))),
          SizedBox(height: 104, child: ListView(scrollDirection: Axis.horizontal, children: [
            for (final (name, icon, term) in workKinds)
              CategoryTile(name: name, icon: icon, active: kind == term,
                  onTap: () => setState(() { kind = kind == term ? null : term;
                      query = (q: kind ?? '', category: null, lat: query.lat, lng: query.lng); })),
          ])),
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

/// Category tile: small icon image, name below, edge glow when selected.
class CategoryTile extends StatelessWidget {
  const CategoryTile({required this.name, required this.icon, required this.active, required this.onTap});
  final String name; final IconData icon; final bool active; final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    const brand = Color(0xFF037E41);
    return Semantics(button: true, selected: active, label: name,
      child: InkWell(onTap: onTap, borderRadius: BorderRadius.circular(16),
        child: SizedBox(width: 78, child: Column(children: [
          Container(width: 62, height: 62,
            decoration: BoxDecoration(color: const Color(0xFFE6F4EC), borderRadius: BorderRadius.circular(16),
              border: Border.all(color: active ? brand : Colors.transparent, width: 2),
              boxShadow: active ? const [BoxShadow(color: Color(0x8C037E41), blurRadius: 16, spreadRadius: 3)] : null),
            child: Icon(icon, size: 32, color: brand)),
          const SizedBox(height: 6),
          Text(name, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 12, fontWeight: active ? FontWeight.w700 : FontWeight.normal,
                  color: active ? const Color(0xFF025C30) : null)),
        ]))));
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
        SaveJobButton(job: job),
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
          child: job.status == 'open'
              ? FilledButton(
                  onPressed: () => _apply(context, ref),
                  child: const Text('Apply'))
              : FilledButton(
                  onPressed: null,
                  child: Text(
                      'This job is ${job.statusLabel.toLowerCase()}')),
        ),
      ),
    );
  }
}


/// Bookmark toggle backed by POST/DELETE /api/v1/jobs/:id/save.
/// Saving needs an account, so guests are sent to sign in first and
/// the save happens only after they return signed in.
class SaveJobButton extends ConsumerWidget {
  const SaveJobButton({super.key, required this.job});
  final GuestJob job;

  Future<void> _toggle(BuildContext context, WidgetRef ref) async {
    var signedIn = await ref.read(sessionProvider.future) != null;
    if (!signedIn && context.mounted) {
      signedIn = await context.push<bool>('/login') ?? false;
    }
    if (!signedIn) return;
    try {
      await ref.read(savedJobsProvider.notifier).toggle(job);
    } catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(error))));
      }
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final signedIn = ref.watch(sessionProvider).valueOrNull != null;
    final savedJobs = ref.watch(savedJobsProvider).valueOrNull;
    final saved =
        signedIn && (savedJobs?.any((j) => j.id == job.id) ?? false);
    return IconButton(
      tooltip: saved ? 'Remove from saved' : 'Save job',
      icon: Icon(saved ? Icons.bookmark : Icons.bookmark_outline),
      onPressed: () => _toggle(context, ref),
    );
  }
}

/// Job card shared by guest home, dashboard and saved jobs.
class JobCard extends StatelessWidget {
  const JobCard({super.key, required this.job});
  final GuestJob job;
  @override
  Widget build(BuildContext context) {
    return Card(
      child: ListTile(
        title: Text(job.title),
        subtitle: Text(
            '${job.pay}\n${job.place}${job.status == 'open' ? '' : ' · ${job.statusLabel}'}'),
        isThreeLine: true,
        trailing: SaveJobButton(job: job),
        onTap: () => context.push('/job', extra: job),
      ),
    );
  }
}
