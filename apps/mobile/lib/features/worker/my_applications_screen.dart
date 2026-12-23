import 'package:flutter/material.dart';

class MyApplicationsScreen extends StatelessWidget {
  const MyApplicationsScreen({super.key});
  @override
  Widget build(BuildContext context) => DefaultTabController(length: 3, child: Scaffold(
    appBar: AppBar(title: const Text('My applications'), bottom: const TabBar(tabs: [Tab(text: 'Active'), Tab(text: 'Past'), Tab(text: 'Saved')])),
    body: TabBarView(children: [
      ListView(padding: const EdgeInsets.all(16), children: [
        _ApplicationCard(title: 'Store helper', company: 'Daily Basket', location: 'HAL 2nd Stage · 2.8 km', date: 'Applied today', status: 'Application sent', color: Colors.blue),
        _ApplicationCard(title: 'Event setup crew', company: 'Blue Lotus Events', location: 'Domlur · 2.1 km', date: 'Applied yesterday', status: 'Employer viewed', color: Colors.orange),
      ]),
      const _EmptyTab(icon: Icons.history, title: 'No past applications', copy: 'Completed or closed applications will show here.'),
      const _EmptyTab(icon: Icons.bookmark_border, title: 'No saved shifts yet', copy: 'Save a nearby job to come back to it later.'),
    ]),
  ));
}

class _ApplicationCard extends StatelessWidget {
  const _ApplicationCard({required this.title, required this.company, required this.location, required this.date, required this.status, required this.color});
  final String title, company, location, date, status;
  final Color color;
  @override
  Widget build(BuildContext context) => Card(margin: const EdgeInsets.only(bottom: 12), child: Padding(padding: const EdgeInsets.all(15), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Row(children: [CircleAvatar(backgroundColor: color.withOpacity(.13), child: Icon(Icons.work_outline, color: color)), const SizedBox(width: 10), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)), Text(company)])), const Icon(Icons.chevron_right)]), const SizedBox(height: 12), Row(children: [const Icon(Icons.location_on_outlined, size: 16), const SizedBox(width: 4), Text(location, style: Theme.of(context).textTheme.bodySmall)]), const SizedBox(height: 11), const Divider(height: 1), const SizedBox(height: 9), Row(children: [Icon(Icons.circle, size: 9, color: color), const SizedBox(width: 6), Text(status, style: Theme.of(context).textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w700)), const Spacer(), Text(date, style: Theme.of(context).textTheme.bodySmall)]), const SizedBox(height: 9), OutlinedButton(onPressed: () => ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Application actions will be available when connected to the API.'))), child: const Text('View application'))])));
}

class _EmptyTab extends StatelessWidget {
  const _EmptyTab({required this.icon, required this.title, required this.copy});
  final IconData icon;
  final String title, copy;
  @override
  Widget build(BuildContext context) => Center(child: Padding(padding: const EdgeInsets.all(32), child: Column(mainAxisSize: MainAxisSize.min, children: [Icon(icon, size: 42, color: Theme.of(context).colorScheme.primary), const SizedBox(height: 12), Text(title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)), const SizedBox(height: 5), Text(copy, textAlign: TextAlign.center)])));
}
