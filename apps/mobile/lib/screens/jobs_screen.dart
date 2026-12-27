import 'dart:async';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';
import '../data/job.dart';
import '../data/job_repository.dart';
import '../widgets/job_card.dart';
import '../widgets/states.dart';
import 'job_detail_screen.dart';

const categories = ['All', 'Delivery', 'Cleaning', 'Cooking / Kitchen', 'Shop helper', 'Tutoring', 'Farm work', 'Construction helper', 'Event help', 'Driving', 'Other'];

class JobsScreen extends StatefulWidget {
  const JobsScreen({super.key});
  @override
  State<JobsScreen> createState() => _JobsScreenState();
}

class _JobsScreenState extends State<JobsScreen> {
  List<Job>? jobs;
  var loading = false, slow = false, offline = false, failed = false, byPay = false;
  var keyword = '', place = '', category = 'All';
  var filterReset = 0;
  late final StreamSubscription<List<ConnectivityResult>> network;

  Timer? slowTimer;

  @override
  void initState() {
    super.initState();
    network = Connectivity().onConnectivityChanged.listen((result) {
      final down = result.contains(ConnectivityResult.none);
      final back = offline && !down;
      setState(() => offline = down);
      if (back) load();
    });
    load();
  }

  @override
  void dispose() {
    network.cancel();
    slowTimer?.cancel();
    super.dispose();
  }

  Future<void> load() async {
    if (loading) return;
    setState(() { loading = true; failed = false; slow = false; });
    slowTimer = Timer(const Duration(seconds: 4), () {
      if (mounted) setState(() => slow = true);
    });
    try {
      final down = !useMock && (await Connectivity().checkConnectivity()).contains(ConnectivityResult.none);
      offline = down;
      if (!down) jobs = await fetchJobs();
    } catch (_) {
      failed = true;
    }
    slowTimer?.cancel();
    if (mounted) setState(() => loading = false);
  }

  List<Job> get shown {
    bool has(String? text, String term) => (text ?? '').toLowerCase().contains(term.trim().toLowerCase());
    return (jobs ?? <Job>[])
        .where((j) => (category == 'All' || j.category == category) && has('${j.title} ${j.description}', keyword) && has(j.place, place))
        .toList()
      ..sort((a, b) => byPay ? b.payAmount.compareTo(a.payAmount) : b.created.compareTo(a.created));
  }

  Widget body() {
    if (loading) {
      return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
        const CircularProgressIndicator(semanticsLabel: 'Loading jobs'),
        if (slow) const Padding(padding: EdgeInsets.all(16), child: Text('Taking longer than usual…')),
      ]));
    }
    if (offline) return StateMessage(icon: Icons.wifi_off, title: 'You’re offline', text: 'Check your connection.', action: 'Retry', onAction: load);
    if (failed) return StateMessage(icon: Icons.error_outline, title: 'Jobs didn’t load', text: 'Please try again.', action: 'Retry', onAction: load);
    final list = shown;
    return RefreshIndicator(
      onRefresh: load,
      child: list.isEmpty
          ? ListView(children: [StateMessage(icon: Icons.search_off, title: 'No matching jobs', text: 'Change or clear your filters.', action: 'Clear filters', onAction: () => setState(() { keyword = place = ''; category = 'All'; filterReset++; }))])
          : ListView.builder(
              padding: const EdgeInsets.all(16),
              itemCount: list.length,
              itemBuilder: (_, i) => JobCard(job: list[i], onTap: () async {
                await Navigator.push(context, MaterialPageRoute(builder: (_) => JobDetailScreen(job: list[i])));
                load();
              }),
            ),
    );
  }

  Widget search(String label, ValueChanged<String> onChanged) => TextFormField(
        key: ValueKey('$label$filterReset'),
        initialValue: label == 'Keyword' ? keyword : place,
        decoration: InputDecoration(labelText: label, isDense: true),
        onChanged: (v) => setState(() => onChanged(v)),
      );

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Jobs'), actions: [
          IconButton(
            tooltip: byPay ? 'Sorted by pay figure. Show newest' : 'Sorted by newest. Sort by pay figure',
            icon: Icon(byPay ? Icons.currency_rupee : Icons.schedule),
            onPressed: () => setState(() => byPay = !byPay),
          ),
        ]),
        body: Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Row(children: [
              Expanded(child: search('Keyword', (v) => keyword = v)),
              const SizedBox(width: 8),
              Expanded(child: search('Location', (v) => place = v)),
            ]),
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.all(8),
            child: Row(children: [
              for (final c in categories)
                Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: Text(c), selected: c == category, onSelected: (_) => setState(() => category = c))),
            ]),
          ),
          Expanded(child: body()),
        ]),
      );
}
