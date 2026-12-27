import 'package:flutter/material.dart';
import 'screens/shell.dart';
import 'theme.dart';

void main() => runApp(const PartTimersApp());

class PartTimersApp extends StatelessWidget {
  const PartTimersApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(title: 'Part-Timers', theme: appTheme, home: const Shell());
}
