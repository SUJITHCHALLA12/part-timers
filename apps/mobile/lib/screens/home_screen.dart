import 'package:flutter/material.dart';
import '../data/job.dart';
import '../data/job_repository.dart';
import '../widgets/job_card.dart';
import 'job_detail_screen.dart';
import 'jobs_screen.dart' show categories;
import 'post_job_screen.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.onBrowse});
  final VoidCallback onBrowse;
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  late Future<List<Job>> jobs = fetchJobs()..ignore();

  Widget title(String t) => Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text(t, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)));
  Widget note(String t) => Card(child: ListTile(title: Text(t)));

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Part-Timers')),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const PostJobScreen())),
          label: const Text('Post a job'),
          icon: const Icon(Icons.add),
        ),
        body: RefreshIndicator(
          onRefresh: () async {
            setState(() => jobs = fetchJobs()..ignore());
            await jobs;
          },
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 88), children: [
            title('Earnings'),
            // API: earnings endpoint does not exist yet.
            Card(child: Column(children: [
              for (final label in ['Today', 'This week', 'Total', 'Pending']) ListTile(dense: true, title: Text(label), trailing: const Text('—')),
              const Padding(padding: EdgeInsets.all(8), child: Text('Placeholder: earnings tracking is not available yet.')),
            ])),
            title('Offers'),
            note('No offers yet'), // API: offers endpoint does not exist yet.
            title('Categories'),
            Wrap(spacing: 8, children: [for (final c in categories.skip(1)) ActionChip(label: Text(c), onPressed: widget.onBrowse)]),
            FutureBuilder<List<Job>>(
              future: jobs,
              builder: (context, snap) {
                if (snap.connectionState != ConnectionState.done) return const LinearProgressIndicator();
                if (snap.hasError) return note('Jobs didn’t load. Pull to retry.');
                final all = snap.data!;
                Widget card(Job j) => JobCard(job: j, onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => JobDetailScreen(job: j))));
                final active = all.where((j) => j.applied && j.status == 'open').toList();
                return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  title('Active jobs'),
                  if (active.isEmpty) note('No active jobs') else ...active.map(card),
                  title('Nearby jobs'), // API: location filtering not available yet.
                  if (all.isEmpty) note('No jobs yet') else ...all.take(5).map(card),
                ]);
              },
            ),
          ]),
        ),
      );
}
