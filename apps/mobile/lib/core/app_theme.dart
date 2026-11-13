import 'package:flutter/material.dart';

import 'design_tokens.dart';

const String appFontFamily = fontFamilySans;

ThemeData buildAppTheme() => ThemeData(
  useMaterial3: true,
  fontFamily: appFontFamily,
  scaffoldBackgroundColor: colorBackground,
  colorScheme: const ColorScheme(
    brightness: Brightness.light,
    primary: colorPrimary,
    onPrimary: colorPrimaryForeground,
    secondary: colorAccent,
    onSecondary: colorAccentForeground,
    error: colorDanger,
    onError: colorPrimaryForeground,
    surface: colorSurface,
    onSurface: colorForeground,
    outline: colorBorder,
  ),
);
