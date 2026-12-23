import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});
  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  bool _worker = true;
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Create account')),
    body: ListView(padding: const EdgeInsets.fromLTRB(22, 10, 22, 26), children: [
      Text('Start with the basics', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
      const SizedBox(height: 6), const Text('Create an account to find nearby shifts or hire local help.'),
      const SizedBox(height: 22),
      SegmentedButton<bool>(segments: const [ButtonSegment(value: true, icon: Icon(Icons.work_outline), label: Text('I’m looking for work')), ButtonSegment(value: false, icon: Icon(Icons.storefront_outlined), label: Text('I’m hiring'))], selected: {_worker}, onSelectionChanged: (value) => setState(() => _worker = value.first)),
      const SizedBox(height: 20),
      const _FieldTitle('Your name'), const TextField(textCapitalization: TextCapitalization.words, textInputAction: TextInputAction.next, decoration: InputDecoration(hintText: 'First and last name', prefixIcon: Icon(Icons.person_outline), border: OutlineInputBorder())),
      const SizedBox(height: 14), const _FieldTitle('Mobile number'), const TextField(keyboardType: TextInputType.phone, textInputAction: TextInputAction.done, decoration: InputDecoration(prefixText: '+91  ', hintText: '98765 43210', prefixIcon: Icon(Icons.phone_iphone), border: OutlineInputBorder())),
      const SizedBox(height: 14), const _FieldTitle('Your area'), const TextField(decoration: InputDecoration(hintText: 'Area or neighbourhood', prefixIcon: Icon(Icons.location_on_outlined), border: OutlineInputBorder())),
      const SizedBox(height: 18),
      FilledButton(onPressed: () => context.go('/otp'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)), child: const Text('Continue with phone')),
      const SizedBox(height: 12), Center(child: TextButton(onPressed: () => context.go('/login'), child: const Text('Already have an account? Sign in'))),
      const SizedBox(height: 8), const Text('By continuing, you agree to our Terms and Privacy Policy.', textAlign: TextAlign.center),
    ]),
  );
}

class _FieldTitle extends StatelessWidget {
  const _FieldTitle(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(bottom: 7), child: Text(text, style: Theme.of(context).textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w700)));
}
