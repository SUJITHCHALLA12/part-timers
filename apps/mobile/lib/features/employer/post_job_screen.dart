import 'package:flutter/material.dart';

/// Employer job posting starter UI. API submission is added with the API slice.
class PostJobScreen extends StatefulWidget {
  const PostJobScreen({super.key});

  @override
  State<PostJobScreen> createState() => _PostJobScreenState();
}

class _PostJobScreenState extends State<PostJobScreen> {
  String _category = 'Shop & retail';
  String _payUnit = 'per shift';

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Post a local job')),
      body: ListView(padding: const EdgeInsets.fromLTRB(20, 6, 20, 24), children: [
        Text('Bring the right people nearby.', style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800, letterSpacing: -.5)),
        const SizedBox(height: 5),
        Text('A few clear details help local workers decide quickly.', style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
        const SizedBox(height: 20),
        _SectionTitle(number: '1', title: 'The role'),
        const SizedBox(height: 10),
        const _FieldLabel('Job title'),
        const TextField(textCapitalization: TextCapitalization.sentences, decoration: InputDecoration(hintText: 'e.g. Evening café helper', border: OutlineInputBorder())),
        const SizedBox(height: 13),
        const _FieldLabel('Category'),
        DropdownButtonFormField<String>(value: _category, decoration: const InputDecoration(border: OutlineInputBorder()), items: const ['Shop & retail', 'Food & café', 'Delivery', 'Cleaning', 'Events', 'Other'].map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(), onChanged: (v) => setState(() => _category = v ?? _category)),
        const SizedBox(height: 20),
        _SectionTitle(number: '2', title: 'When and where'),
        const SizedBox(height: 10),
        const _FieldLabel('Work address or landmark'),
        const TextField(decoration: InputDecoration(hintText: 'Area, street or nearby landmark', prefixIcon: Icon(Icons.location_on_outlined), border: OutlineInputBorder())),
        const SizedBox(height: 13),
        const _FieldLabel('Shift timing'),
        const TextField(decoration: InputDecoration(hintText: 'e.g. Today, 4 pm – 9 pm', prefixIcon: Icon(Icons.schedule), border: OutlineInputBorder())),
        const SizedBox(height: 20),
        _SectionTitle(number: '3', title: 'Pay and details'),
        const SizedBox(height: 10),
        const _FieldLabel('Pay'),
        Row(children: [Expanded(child: TextFormField(keyboardType: TextInputType.number, decoration: const InputDecoration(prefixText: '₹ ', hintText: '650', border: OutlineInputBorder()))), const SizedBox(width: 10), SizedBox(width: 140, child: DropdownButtonFormField<String>(value: _payUnit, decoration: const InputDecoration(border: OutlineInputBorder()), items: const ['per shift', 'per hour', 'per day'].map((e) => DropdownMenuItem(value: e, child: Text(e))).toList(), onChanged: (v) => setState(() => _payUnit = v ?? _payUnit)))]),
        const SizedBox(height: 13),
        const _FieldLabel('What will they do?'),
        const TextField(maxLines: 3, textCapitalization: TextCapitalization.sentences, decoration: InputDecoration(hintText: 'Describe the work, experience needed, and anything workers should bring.', alignLabelWithHint: true, border: OutlineInputBorder())),
        const SizedBox(height: 18),
        Container(padding: const EdgeInsets.all(13), decoration: BoxDecoration(color: theme.colorScheme.secondaryContainer.withOpacity(.45), borderRadius: BorderRadius.circular(14)), child: const Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Icon(Icons.shield_outlined, size: 19), SizedBox(width: 9), Expanded(child: Text('Be clear about the location, shift hours and pay. Jobs are for in-person work.'))])),
        const SizedBox(height: 16),
        FilledButton.icon(onPressed: () => ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Posting will be available when employer accounts are connected.'))), icon: const Icon(Icons.campaign_outlined), label: const Text('Preview and post'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52))),
      ]),
    );
  }
}

class _FieldLabel extends StatelessWidget {
  const _FieldLabel(this.label);
  final String label;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(bottom: 7), child: Text(label, style: Theme.of(context).textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w700)));
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle({required this.number, required this.title});
  final String number, title;
  @override
  Widget build(BuildContext context) => Row(children: [CircleAvatar(radius: 13, child: Text(number, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.bold))), const SizedBox(width: 9), Text(title, style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800))]);
}
