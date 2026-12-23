import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

/// Worker discovery starter UI. Data wiring follows the API foundation.
class JobListScreen extends StatelessWidget {
  const JobListScreen({super.key});
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Find work'), actions: [IconButton(tooltip: 'Profile', icon: const Icon(Icons.account_circle_outlined), onPressed: () => context.go('/profile'))]),
      body: ListView(padding: const EdgeInsets.fromLTRB(18, 4, 18, 20), children: [
        Text('Good morning 👋', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
        const SizedBox(height: 4),
        const Row(children: [Icon(Icons.location_on_outlined, size: 17), SizedBox(width: 3), Text('Jobs near Indiranagar, Bengaluru')]),
        const SizedBox(height: 18),
        TextField(decoration: InputDecoration(hintText: 'Role, skill or area', prefixIcon: const Icon(Icons.search), filled: true, border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none))),
        const SizedBox(height: 12),
        SizedBox(height: 38, child: ListView(scrollDirection: Axis.horizontal, children: const [ _Category('All nearby', true), _Category('Food & café', false), _Category('Delivery', false), _Category('Events', false)])),
        const SizedBox(height: 22),
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text('Shifts near you', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)), const Text('Within 5 km')]),
        const SizedBox(height: 10),
        _JobCard(title: 'Counter assistant', company: 'Mango Tree Café', place: '100 Feet Road · 1.2 km', shift: 'Today · 4 pm – 9 pm', pay: '₹650', icon: Icons.local_cafe_outlined, color: Colors.orange),
        _JobCard(title: 'Event setup crew', company: 'Blue Lotus Events', place: 'Domlur · 2.1 km', shift: 'Tomorrow · 8 am – 2 pm', pay: '₹900', icon: Icons.celebration_outlined, color: Colors.purple),
        _JobCard(title: 'Store helper', company: 'Daily Basket', place: 'HAL 2nd Stage · 2.8 km', shift: 'Fri · 10 am – 6 pm', pay: '₹800', icon: Icons.shopping_basket_outlined, color: Colors.teal),
      ]),
      bottomNavigationBar: BottomNavigationBar(currentIndex: 0, onTap: (i) { if (i == 1) context.go('/applications'); if (i == 2) context.go('/post-job'); }, items: const [BottomNavigationBarItem(icon: Icon(Icons.work_outline), label: 'Find work'), BottomNavigationBarItem(icon: Icon(Icons.assignment_outlined), label: 'Applications'), BottomNavigationBarItem(icon: Icon(Icons.add_business_outlined), label: 'Post a job')]),
    );
  }
}

class _Category extends StatelessWidget {
  const _Category(this.label, this.selected);
  final String label;
  final bool selected;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(right: 8), child: FilterChip(label: Text(label), selected: selected, onSelected: (_) {}));
}

class _JobCard extends StatelessWidget {
  const _JobCard({required this.title, required this.company, required this.place, required this.shift, required this.pay, required this.icon, required this.color});
  final String title, company, place, shift, pay;
  final IconData icon;
  final Color color;
  @override
  Widget build(BuildContext context) => Card(margin: const EdgeInsets.only(bottom: 12), child: InkWell(borderRadius: BorderRadius.circular(16), onTap: () => context.go('/jobs/1'), child: Padding(padding: const EdgeInsets.all(15), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Container(width: 44, height: 44, decoration: BoxDecoration(color: color.withOpacity(.12), borderRadius: BorderRadius.circular(13)), child: Icon(icon, color: color)), const SizedBox(width: 12), Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)), Text(company, style: Theme.of(context).textTheme.bodySmall)])), Text(pay, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800))]),
    const SizedBox(height: 13), Row(children: [const Icon(Icons.place_outlined, size: 16), const SizedBox(width: 4), Expanded(child: Text(place, style: Theme.of(context).textTheme.bodySmall))]),
    const SizedBox(height: 6), Row(children: [const Icon(Icons.schedule, size: 16), const SizedBox(width: 4), Text(shift, style: Theme.of(context).textTheme.bodySmall)]),
    const SizedBox(height: 13), const Divider(height: 1), const SizedBox(height: 9), const Row(children: [Icon(Icons.bolt, size: 16, color: Colors.green), SizedBox(width: 4), Text('Quick apply'), Spacer(), Text('View shift  →')]),
  ]))));
}
