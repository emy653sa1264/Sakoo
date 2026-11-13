import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sakko/app.dart';

void main() {
  testWidgets('SakkoApp is RTL and shows app name', (t) async {
    await t.pumpWidget(const ProviderScope(child: SakkoApp()));
    await t.pumpAndSettle();
    final ctx = t.element(find.text('سکو'));
    expect(Directionality.of(ctx), TextDirection.rtl);
  });
}
