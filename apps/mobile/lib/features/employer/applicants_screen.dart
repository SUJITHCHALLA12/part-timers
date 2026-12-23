import 'package:flutter/material.dart';

class ApplicantsScreen extends StatelessWidget {
  const ApplicantsScreen({super.key, required this.jobId});
  final String jobId;
  @override
  Widget build(BuildContext context) => DefaultTabController(length: 3, child: Scaffold(
    appBar: AppBar(title: const Text('Applicants'), bottom: const TabBar(tabs: [Tab(text: 'New · 2'), Tab(text: 'Shortlisted'), Tab(text: 'Declined')])),
    body: Column(children: [Container(width: double.infinity, padding: const EdgeInsets.fromLTRB(17, 12, 17, 12), color: Theme.of(context).colorScheme.surfaceVariant.withOpacity(.45), child: const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('Counter assistant', style: TextStyle(fontWeight: FontWeight.w800)), Text('Today · 4–9 pm · Indiranagar · ₹650 / shift')])), Expanded(child: TabBarView(children: [
      ListView(padding: const EdgeInsets.all(14), children: const [
        _ApplicantCard(name: 'Ananya Rao', area: 'Indiranagar · 1.1 km', skills: 'Café service · 1 year experience', availability: 'Available today after 3 pm', initials: 'AR', color: Colors.teal),
        _ApplicantCard(name: 'Ravi Kumar', area: 'Domlur · 2.4 km', skills: 'Customer service · Food prep', availability: 'Available today', initials: 'RK', color: Colors.deepOrange),
      ]),
      const _ApplicantsEmpty(title: 'No one shortlisted yet', copy: 'Shortlisted people will appear here.'),
      const _ApplicantsEmpty(title: 'No declined applications', copy: 'Declined people will appear here.'),
    ]))]),
  ));
}

class _ApplicantCard extends StatelessWidget {
  const _ApplicantCard({required this.name, required this.area, required this.skills, required this.availability, required this.initials, required this.color});
  final String name, area, skills, availability, initials;
  final Color color;
  @override
  Widget build(BuildContext context) => Card(margin: const EdgeInsets.only(bottom: 12), child: Padding(padding: const EdgeInsets.all(14), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Row(children: [CircleAvatar(backgroundColor: color.withOpacity(.14), foregroundColor: color, child: Text(initials, style: const TextStyle(fontWeight: FontWeight.w800))), const SizedBox(width: 10), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(name, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)), Text(area, style: Theme.of(context).textTheme.bodySmall)])), IconButton(tooltip: 'More actions', onPressed: () {}, icon: const Icon(Icons.more_horiz))]), const SizedBox(height: 8), Text(skills), const SizedBox(height: 6), Row(children: [const Icon(Icons.event_available_outlined, size: 17), const SizedBox(width: 5), Text(availability, style: Theme.of(context).textTheme.bodySmall)]), const SizedBox(height: 12), Row(children: [Expanded(child: OutlinedButton(onPressed: () => ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Applicant actions will be enabled when hiring is connected.'))), child: const Text('Shortlist'))), const SizedBox(width: 9), Expanded(child: FilledButton.icon(onPressed: () => ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Calling applicants will be enabled when hiring is connected.'))), icon: const Icon(Icons.call_outlined, size: 17), label: const Text('Call')))])])));
}

class _ApplicantsEmpty extends StatelessWidget {
  const _ApplicantsEmpty({required this.title, required this.copy});
  final String title, copy;
  @override
  Widget build(BuildContext context) => Center(child: Column(mainAxisSize: MainAxisSize.min, children: [const Icon(Icons.people_outline, size: 42), const SizedBox(height: 10), Text(title, style: const TextStyle(fontWeight: FontWeight.w700)), Text(copy)]));
}
