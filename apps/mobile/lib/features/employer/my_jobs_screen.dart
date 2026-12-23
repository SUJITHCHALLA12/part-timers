import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

class MyJobsScreen extends StatelessWidget {
  const MyJobsScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('My job posts'), actions: [IconButton(tooltip: 'Profile', onPressed: () => context.push('/profile'), icon: const Icon(Icons.account_circle_outlined))]),
    floatingActionButton: FloatingActionButton.extended(onPressed: () => context.push('/post-job'), icon: const Icon(Icons.add), label: const Text('Post a job')),
    body: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 90), children: [
      Text('Your local hiring', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)), const SizedBox(height: 5), const Text('Manage shifts and review people who applied.'),
      const SizedBox(height: 17),
      const Row(children: [Expanded(child: _SummaryCard(title: 'Open posts', value: '2', icon: Icons.work_outline)), SizedBox(width: 9), Expanded(child: _SummaryCard(title: 'Applicants', value: '5', icon: Icons.people_outline))]),
      const SizedBox(height: 16),
      _EmployerJob(title: 'Counter assistant', place: 'Indiranagar · Today, 4–9 pm', pay: '₹650 / shift', applicants: '3 applicants', status: 'Hiring', id: '1'),
      _EmployerJob(title: 'Weekend stock helper', place: 'Domlur · Sat, 10 am–4 pm', pay: '₹700 / shift', applicants: '2 applicants', status: 'Hiring', id: '2'),
    ]),
  );
}

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({required this.title, required this.value, required this.icon});
  final String title, value;
  final IconData icon;
  @override
  Widget build(BuildContext context) => Card(child: Padding(padding: const EdgeInsets.all(14), child: Row(children: [Icon(icon, color: Theme.of(context).colorScheme.primary), const SizedBox(width: 10), Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(value, style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)), Text(title, style: Theme.of(context).textTheme.bodySmall)])])));
}

class _EmployerJob extends StatelessWidget {
  const _EmployerJob({required this.title, required this.place, required this.pay, required this.applicants, required this.status, required this.id});
  final String title, place, pay, applicants, status, id;
  @override
  Widget build(BuildContext context) => Card(margin: const EdgeInsets.only(bottom: 12), child: Padding(padding: const EdgeInsets.all(15), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Row(children: [Expanded(child: Text(title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800))), Chip(label: Text(status), visualDensity: VisualDensity.compact)]), Text(place), const SizedBox(height: 8), Text(pay, style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800)), const Divider(height: 20), Row(children: [const Icon(Icons.people_outline, size: 18), const SizedBox(width: 5), Expanded(child: Text(applicants)), TextButton(onPressed: () => context.push('/my-jobs/$id/applicants'), child: const Text('Review'))]), OutlinedButton.icon(onPressed: () => ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Post editing will be available when connected to the API.'))), icon: const Icon(Icons.edit_outlined, size: 17), label: const Text('Edit post'))])));
}
