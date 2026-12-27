import 'package:flutter/material.dart';
import '../data/job.dart';
import '../data/job_repository.dart';
import '../services/api_client.dart';
import 'login_screen.dart';

class JobDetailScreen extends StatefulWidget {
  const JobDetailScreen({super.key, required this.job});
  final Job job;
  @override
  State<JobDetailScreen> createState() => _JobDetailScreenState();
}

class _JobDetailScreenState extends State<JobDetailScreen> {
  var busy = false;
  late var applied = widget.job.applied;

  Future<void> apply() async {
    setState(() => busy = true);
    var message = 'Application sent';
    try {
      if (!await ensureLoggedIn(context)) {
        if (mounted) setState(() => busy = false);
        return;
      }
      await applyToJob(widget.job.id);
      applied = true;
    } on ApiException catch (e) {
      message = e.message;
    } catch (_) {
      message = 'Could not apply. Check your internet and try again.';
    }
    if (!mounted) return;
    setState(() => busy = false);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final job = widget.job;
    final rows = {'Pay': job.payLabel, 'Location': job.place, 'Schedule': job.schedule, 'Category': job.category, 'Employer': job.employer, 'Details': job.description};
    return Scaffold(
      appBar: AppBar(title: const Text('Job details')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Text(job.title, style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 12),
        for (final row in rows.entries)
          if (row.value != null) Card(child: ListTile(title: Text(row.key), subtitle: Text(row.value!))),
      ]),
      bottomNavigationBar: SafeArea(
        minimum: const EdgeInsets.all(16),
        child: FilledButton(
          onPressed: busy || applied || job.mine || job.id < 0 ? null : apply,
          child: Text(job.id < 0 ? 'Sample job' : job.mine ? 'Your job' : applied ? 'Applied' : 'Apply'),
        ),
      ),
    );
  }
}
