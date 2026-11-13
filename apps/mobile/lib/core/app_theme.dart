import 'package:flutter/material.dart';

// Placeholder palette. Task 7 replaces these with design tokens.
const Color placeholderSeedColor = Color(0xFF455A64);
const String appFontFamily = 'Vazirmatn';

ThemeData buildAppTheme() => ThemeData(
  useMaterial3: true,
  fontFamily: appFontFamily,
  colorScheme: ColorScheme.fromSeed(seedColor: placeholderSeedColor),
);
