import 'package:flutter/material.dart';
import '../data/job.dart';

class JobCard extends StatelessWidget {
  const JobCard({super.key, required this.job, required this.onTap});
  final Job job;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Card(
        clipBehavior: Clip.antiAlias,
        child: ListTile(
          contentPadding: const EdgeInsets.all(16),
          onTap: onTap,
          title: Text(job.title, style: Theme.of(context).textTheme.titleMedium),
          subtitle: Text([job.payLabel, job.place, job.schedule, job.category].nonNulls.join('\n')),
          trailing: const Icon(Icons.chevron_right),
        ),
      );
}
