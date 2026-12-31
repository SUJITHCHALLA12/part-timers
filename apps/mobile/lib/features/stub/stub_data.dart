import 'package:flutter/material.dart';

/// Shared presentation for the remaining honest stubs (messages and
/// earnings have no backend yet) and for real screens' empty, loading
/// and error states. Saved jobs, notifications, outcomes/ratings,
/// employer edit/repost and account deletion are wired to the API;
/// nothing in this file holds sample data any more.

const stubBanner = 'Sample data — this part is not connected yet.';

class StubBanner extends StatelessWidget {
  const StubBanner({super.key});
  @override
  Widget build(BuildContext context) => const Card(
        color: Color(0xFFFFF3E0),
        child: ListTile(
          leading: Icon(Icons.info_outline),
          title: Text(stubBanner),
          subtitle: Text('Actions here stay on this phone only.'),
        ),
      );
}

/// Shared empty/error/loading presentation for stub and real screens.
class StateBlock extends StatelessWidget {
  const StateBlock({super.key, required this.icon, required this.title, required this.text, this.action, this.onAction});
  final IconData icon;
  final String title, text;
  final String? action;
  final VoidCallback? onAction;
  @override
  Widget build(BuildContext context) => ListView(padding: const EdgeInsets.all(24), children: [
        const SizedBox(height: 48),
        Icon(icon, size: 56),
        const SizedBox(height: 16),
        Text(title, style: Theme.of(context).textTheme.titleLarge, textAlign: TextAlign.center),
        const SizedBox(height: 8),
        Text(text, textAlign: TextAlign.center),
        if (action != null) ...[
          const SizedBox(height: 16),
          FilledButton(onPressed: onAction, child: Text(action!)),
        ],
      ]);
}
