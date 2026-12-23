import 'package:flutter/material.dart';

class JobDetailScreen extends StatelessWidget {
  const JobDetailScreen({super.key, required this.jobId});
  final String jobId;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Shift details'), actions: [IconButton(tooltip: 'Save shift', onPressed: () => ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Saved jobs will appear in your profile.'))), icon: const Icon(Icons.bookmark_border))]),
    bottomNavigationBar: SafeArea(child: Padding(padding: const EdgeInsets.fromLTRB(16, 8, 16, 12), child: FilledButton.icon(onPressed: () => ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Applications will be enabled when connected to the API.'))), icon: const Icon(Icons.send_outlined), label: const Text('Apply for this shift'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50))))),
    body: ListView(padding: const EdgeInsets.fromLTRB(18, 4, 18, 24), children: [
      Card(child: Padding(padding: const EdgeInsets.all(18), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Chip(avatar: Icon(Icons.bolt, size: 16), label: Text('Quick hire')), const SizedBox(height: 7),
        Text('Counter assistant', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
        const SizedBox(height: 5), const Text('Mango Tree Café · Food & café'),
        const SizedBox(height: 17), Row(children: [const Icon(Icons.currency_rupee, size: 19), const SizedBox(width: 5), Text('₹650', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)), const Text(' / shift')]),
        const SizedBox(height: 14), const _DetailLine(icon: Icons.place_outlined, title: 'Where', value: '100 Feet Road, Indiranagar · 1.2 km away'),
        const SizedBox(height: 10), const _DetailLine(icon: Icons.schedule, title: 'When', value: 'Today · 4:00 pm – 9:00 pm'),
        const SizedBox(height: 10), const _DetailLine(icon: Icons.people_outline, title: 'Openings', value: '2 people needed'),
      ]))),
      const SizedBox(height: 8),
      Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('About the shift', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)), const SizedBox(height: 8), const Text('Help greet customers, take counter orders and keep the front area tidy during the evening rush. Café or retail experience is helpful, but a friendly attitude matters most.'), const SizedBox(height: 12), const Wrap(spacing: 7, children: [Chip(label: Text('Customer service')), Chip(label: Text('Evening shift'))])]))),
      const SizedBox(height: 8),
      Card(child: ListTile(leading: const CircleAvatar(child: Icon(Icons.storefront_outlined)), title: const Text('Mango Tree Café'), subtitle: const Text('Local employer · Usually responds within a day'), trailing: TextButton(onPressed: () {}, child: const Text('Details')))),
      const Padding(padding: EdgeInsets.all(10), child: Text('Job preview · ID $jobId', textAlign: TextAlign.center)),
    ]),
  );
}

class _DetailLine extends StatelessWidget {
  const _DetailLine({required this.icon, required this.title, required this.value});
  final IconData icon;
  final String title, value;
  @override
  Widget build(BuildContext context) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Icon(icon, size: 19), const SizedBox(width: 9), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: Theme.of(context).textTheme.labelMedium), Text(value, style: Theme.of(context).textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600))]))]);
}
