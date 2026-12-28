import 'package:flutter/material.dart';

// Logo palette: brand green #037E41, dark shade for app bar, mint tint surface.
const green = Color(0xFF037E41), greenDark = Color(0xFF025C30), mint = Color(0xFFE6F4EC), ink = Color(0xFF14241E);

final appTheme = ThemeData(
  useMaterial3: true,
  colorScheme: ColorScheme.fromSeed(seedColor: green).copyWith(primary: green, onPrimary: Colors.white, secondary: greenDark, surface: Colors.white, onSurface: ink),
  scaffoldBackgroundColor: mint,
  appBarTheme: const AppBarTheme(backgroundColor: greenDark, foregroundColor: Colors.white),
  cardTheme: const CardThemeData(color: Colors.white, margin: EdgeInsets.only(bottom: 12)),
  filledButtonTheme: FilledButtonThemeData(
    style: FilledButton.styleFrom(backgroundColor: green, foregroundColor: Colors.white, minimumSize: const Size(64, 52)),
  ),
  inputDecorationTheme: const InputDecorationTheme(filled: true, fillColor: Colors.white, border: OutlineInputBorder()),
);
