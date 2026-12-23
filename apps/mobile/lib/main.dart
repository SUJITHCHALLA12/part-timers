import 'package:flutter/material.dart';

import 'app/router.dart';

void main() {
  runApp(const PartTimersApp());
}

class PartTimersApp extends StatelessWidget {
  const PartTimersApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp.router(
      title: 'Part-Timers',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: Colors.teal),
        useMaterial3: true,
      ),
      routerConfig: appRouter,
    );
  }
}
