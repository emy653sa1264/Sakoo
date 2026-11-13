import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:go_router/go_router.dart';

import 'core/app_theme.dart';

final _router = GoRouter(
  routes: [GoRoute(path: '/', builder: (_, _) => const HomeScreen())],
);

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) =>
      const Scaffold(body: Center(child: Text('سکو')));
}

class SakkoApp extends StatelessWidget {
  const SakkoApp({super.key});

  @override
  Widget build(BuildContext context) => MaterialApp.router(
    title: 'سکو',
    theme: buildAppTheme(),
    locale: const Locale('fa', 'IR'),
    supportedLocales: const [Locale('fa', 'IR')],
    localizationsDelegates: const [
      GlobalMaterialLocalizations.delegate,
      GlobalWidgetsLocalizations.delegate,
      GlobalCupertinoLocalizations.delegate,
    ],
    routerConfig: _router,
  );
}
