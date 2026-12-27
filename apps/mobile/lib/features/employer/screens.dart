import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../stub/stub_data.dart';

/// Screen 9 — employer dashboard (stub).
class EmployerDashboard extends ConsumerWidget {
  const EmployerDashboard({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final posts = ref.watch(stubProvider).posts;
    final open = posts.where((p) => p.status == 'open').length;
    final applicants = posts.fold<int>(0, (sum, p) => sum + p.applicants);
    return Scaffold(
      appBar: AppBar(title: const Text('Hire help')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        const StubBanner(),
        Row(children: [
          Expanded(child: Card(child: ListTile(title: Text('$open', style: Theme.of(context).textTheme.headlineSmall), subtitle: const Text('Open posts')))),
          const SizedBox(width: 12),
          Expanded(child: Card(child: ListTile(title: Text('$applicants', style: Theme.of(context).textTheme.headlineSmall), subtitle: const Text('Applicants')))),
        ]),
        const SizedBox(height: 12),
        FilledButton.icon(onPressed: () => context.push('/post-job'), icon: const Icon(Icons.add), label: const Text('Post a part-time job')),
        const SizedBox(height: 12),
        Card(child: ListTile(
          leading: const Icon(Icons.list_alt_outlined),
          title: const Text('My posted jobs'),
          subtitle: const Text('Edit, close, repost, mark filled'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => context.push('/my-posts'),
        )),
        Card(child: ListTile(
          leading: const Icon(Icons.people_outline),
          title: const Text('Applicants'),
          subtitle: const Text('Review nearby workers who applied'),
          trailing: const Icon(Icons.chevron_right),
          onTap: () => context.push('/applicants'),
        )),
        const SizedBox(height: 8),
        const Text('Workers see only your area and approximate distance. '
            'Phone numbers and exact address are shared only after you hire someone.'),
      ]),
    );
  }
}

/// Screen 10 — post a job with worker preview (stub).
class PostJobScreen extends ConsumerStatefulWidget {
  const PostJobScreen({super.key});
  @override
  ConsumerState<PostJobScreen> createState() => _PostJobState();
}

class _PostJobState extends ConsumerState<PostJobScreen> {
  final title = TextEditingController(), pay = TextEditingController(), area = TextEditingController(),
      when = TextEditingController(), desc = TextEditingController();
  String category = 'Shop helper', period = 'hour';
  int headcount = 1;
  String? error;
  bool preview = false;

  @override
  void dispose() {
    for (final c in [title, pay, area, when, desc]) {
      c.dispose();
    }
    super.dispose();
  }

  void _post() {
    if (title.text.trim().isEmpty || pay.text.trim().isEmpty || area.text.trim().isEmpty) {
      setState(() => error = 'Add a title, pay and area to post.');
      return;
    }
    ref.read(stubProvider.notifier).addPost(Post(
          id: 'local-${DateTime.now().millisecondsSinceEpoch}',
          title: title.text.trim(), category: category,
          pay: '₹${pay.text.trim()} / $period', area: area.text.trim(),
          status: 'open', applicants: 0,
        ));
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Posted on this phone (sample).')));
    context.pop();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Post a job')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        const StubBanner(),
        TextField(controller: title, decoration: const InputDecoration(labelText: 'Job title, e.g. Cafe helper, weekends')),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          value: category,
          decoration: const InputDecoration(labelText: 'Category'),
          items: [for (final c in const ['Shop helper', 'Cafe', 'Delivery', 'Tutoring', 'Cleaning', 'Events', 'Office help', 'Other']) DropdownMenuItem(value: c, child: Text(c))],
          onChanged: (v) => setState(() => category = v ?? category),
        ),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(child: TextField(controller: pay, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Pay (₹)'))),
          const SizedBox(width: 12),
          Expanded(child: DropdownButtonFormField<String>(
            value: period,
            decoration: const InputDecoration(labelText: 'Per'),
            items: [for (final p in const ['hour', 'day', 'shift']) DropdownMenuItem(value: p, child: Text(p))],
            onChanged: (v) => setState(() => period = v ?? period),
          )),
        ]),
        const SizedBox(height: 12),
        TextField(controller: when, decoration: const InputDecoration(labelText: 'When, e.g. Sat-Sun 10am-4pm')),
        const SizedBox(height: 12),
        TextField(controller: area, decoration: const InputDecoration(labelText: 'Area (workers see area only, not exact address)')),
        const SizedBox(height: 12),
        Row(children: [
          const Text('Workers needed'),
          const Spacer(),
          IconButton(onPressed: headcount > 1 ? () => setState(() => headcount--) : null, icon: const Icon(Icons.remove_circle_outline)),
          Text('$headcount'),
          IconButton(onPressed: () => setState(() => headcount++), icon: const Icon(Icons.add_circle_outline)),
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
        FilledButton(onPressed: _post, child: const Text('Post job (sample — not connected yet)')),
      ]),
    );
  }
}

/// Screen 11 — my posts: edit/close/repost/filled (stub).
class MyPostsScreen extends ConsumerWidget {
  const MyPostsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final posts = ref.watch(stubProvider).posts;
    return Scaffold(
      appBar: AppBar(title: const Text('My posted jobs')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => context.push('/post-job'),
        icon: const Icon(Icons.add),
        label: const Text('Post job'),
      ),
      body: posts.isEmpty
          ? StateBlock(
              icon: Icons.work_outline,
              title: 'No jobs posted yet',
              text: 'Post a part-time job and nearby workers can apply.',
              action: 'Post a job',
              onAction: () => context.push('/post-job'),
            )
          : ListView(padding: const EdgeInsets.all(16), children: [
              const StubBanner(),
              for (final p in posts)
                Card(child: ListTile(
                  title: Text(p.title),
                  subtitle: Text('${p.pay} · ${p.area}\n${p.applicants} applicants · ${p.status}'),
                  isThreeLine: true,
                  trailing: PopupMenuButton<String>(
                    onSelected: (v) {
                      final store = ref.read(stubProvider.notifier);
                      switch (v) {
                        case 'applicants':
                          context.push('/applicants');
                        case 'filled':
                          store.updatePost(p.id, status: 'filled');
                        case 'close':
                          store.updatePost(p.id, status: 'closed');
                        case 'repost':
                          store.updatePost(p.id, status: 'open');
                        case 'edit':
                          _editTitle(context, ref, p);
                      }
                    },
                    itemBuilder: (_) => const [
                      PopupMenuItem(value: 'applicants', child: Text('View applicants')),
                      PopupMenuItem(value: 'edit', child: Text('Edit title')),
                      PopupMenuItem(value: 'filled', child: Text('Mark filled')),
                      PopupMenuItem(value: 'close', child: Text('Close post')),
                      PopupMenuItem(value: 'repost', child: Text('Repost (open again)')),
                    ],
                  ),
                )),
            ]),
    );
  }

  Future<void> _editTitle(BuildContext context, WidgetRef ref, Post post) async {
    final controller = TextEditingController(text: post.title);
    final saved = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Edit title'),
        content: TextField(controller: controller, autofocus: true),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Save')),
        ],
      ),
    );
    if (saved == true && controller.text.trim().isNotEmpty) {
      ref.read(stubProvider.notifier).updatePost(post.id, title: controller.text.trim());
    }
    controller.dispose();
  }
}

/// Screen 12 — applicants: sort, shortlist, hire, reject (stub).
/// No phone numbers or exact addresses before hire.
class ApplicantsScreen extends ConsumerStatefulWidget {
  const ApplicantsScreen({super.key});
  @override
  ConsumerState<ApplicantsScreen> createState() => _ApplicantsState();
}

class _ApplicantsState extends ConsumerState<ApplicantsScreen> {
  String sort = 'distance';
  @override
  Widget build(BuildContext context) {
    final applicants = [...ref.watch(stubProvider).applicants];
    switch (sort) {
      case 'rating':
        applicants.sort((a, b) => b.rating.compareTo(a.rating));
      case 'availability':
        applicants.sort((a, b) => a.availability.compareTo(b.availability));
      default:
        applicants.sort((a, b) => a.distanceKm.compareTo(b.distanceKm));
    }
    return Scaffold(
      appBar: AppBar(title: const Text('Applicants')),
      body: applicants.isEmpty
          ? const StateBlock(icon: Icons.people_outline, title: 'No applicants yet', text: 'Workers who apply will appear here.')
          : ListView(padding: const EdgeInsets.all(16), children: [
              const StubBanner(),
              Wrap(spacing: 8, children: [
                for (final s in const [('distance', 'Nearest'), ('rating', 'Top rated'), ('availability', 'Availability')])
                  ChoiceChip(label: Text(s.$2), selected: sort == s.$1, onSelected: (_) => setState(() => sort = s.$1)),
              ]),
              const SizedBox(height: 12),
              for (final a in applicants)
                Card(child: ListTile(
                  leading: const CircleAvatar(child: Icon(Icons.person_outline)),
                  title: Text(a.name),
                  subtitle: Text('~${a.distanceKm} km · ${a.area} · ★ ${a.rating}\nAvailable: ${a.availability} · ${a.status}'),
                  isThreeLine: true,
                  trailing: PopupMenuButton<String>(
                    onSelected: (v) => ref.read(stubProvider.notifier).setApplicantStatus(a.id, v),
                    itemBuilder: (_) => const [
                      PopupMenuItem(value: 'shortlisted', child: Text('Shortlist')),
                      PopupMenuItem(value: 'hired', child: Text('Hire')),
                      PopupMenuItem(value: 'rejected', child: Text('Reject')),
                    ],
                  ),
                )),
              const Text('Contact details are shared only after you hire someone.'),
            ]),
    );
  }
}
