import 'package:flutter/material.dart';

const green = Color(0xFF0F4C3A), mint = Color(0xFFE3F5EC), orange = Color(0xFFFF8A2A), ink = Color(0xFF1F2622);

final appTheme = ThemeData(
  useMaterial3: true,
  colorScheme: ColorScheme.fromSeed(seedColor: green).copyWith(primary: green, surface: Colors.white, onSurface: ink),
  scaffoldBackgroundColor: mint,
  appBarTheme: const AppBarTheme(backgroundColor: green, foregroundColor: Colors.white),
  cardTheme: const CardThemeData(color: Colors.white, margin: EdgeInsets.only(bottom: 12)),
  filledButtonTheme: FilledButtonThemeData(
    style: FilledButton.styleFrom(backgroundColor: orange, foregroundColor: ink, minimumSize: const Size(64, 52)),
  ),
  inputDecorationTheme: const InputDecorationTheme(filled: true, fillColor: Colors.white, border: OutlineInputBorder()),
);
