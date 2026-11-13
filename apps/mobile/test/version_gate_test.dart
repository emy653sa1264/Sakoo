import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sakko/core/version_gate.dart';

Widget host(Future<String> Function() fetch, String current) => MaterialApp(
  home: VersionGate(
    fetchMinVersion: fetch,
    current: current,
    child: const Text('child'),
  ),
);

void main() {
  group('isSupported', () {
    test('equal', () => expect(isSupported('1.0.0', '1.0.0'), isTrue));
    test('older', () => expect(isSupported('0.9.9', '1.0.0'), isFalse));
    test(
      'numeric not string compare',
      () => expect(isSupported('1.10.0', '1.9.0'), isTrue),
    );
    test('malformed throws', () {
      expect(() => isSupported('1.0', '1.0.0'), throwsFormatException);
      expect(() => isSupported('1.0.0', 'a.b.c'), throwsFormatException);
    });
  });

  group('VersionGate', () {
    testWidgets('loading shows spinner', (t) async {
      await t.pumpWidget(host(() async => '1.0.0', '1.0.0'));
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      await t.pumpAndSettle();
    });
    testWidgets('unsupported blocks child', (t) async {
      await t.pumpWidget(host(() async => '2.0.0', '1.0.0'));
      await t.pumpAndSettle();
      expect(find.text('به‌روزرسانی لازم است'), findsOneWidget);
      expect(find.text('child'), findsNothing);
    });
    testWidgets('supported shows child', (t) async {
      await t.pumpWidget(host(() async => '1.0.0', '1.0.0'));
      await t.pumpAndSettle();
      expect(find.text('child'), findsOneWidget);
    });
    testWidgets('fetch failure fails open', (t) async {
      await t.pumpWidget(host(() async => throw Exception('offline'), '1.0.0'));
      await t.pumpAndSettle();
      expect(find.text('child'), findsOneWidget);
    });
  });
}
