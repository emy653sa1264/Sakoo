import 'package:flutter_test/flutter_test.dart';
import 'package:sakko/core/persian.dart';

void main() {
  group('toPersianDigits', () {
    test(
      'converts latin digits',
      () => expect(toPersianDigits('1234'), '۱۲۳۴'),
    );
    test(
      'leaves other text and existing persian digits',
      () => expect(toPersianDigits('order #12 ۳۴'), 'order #۱۲ ۳۴'),
    );
    test(
      'leaves arabic-indic digits untouched',
      () => expect(toPersianDigits('٣'), '٣'),
    );
  });

  group('formatToman', () {
    test(
      'formats with separators',
      () => expect(formatToman(100000), '۱۰۰٬۰۰۰ تومان'),
    );
    test('formats zero', () => expect(formatToman(0), '۰ تومان'));
    test('formats negative', () => expect(formatToman(-1500), '-۱٬۵۰۰ تومان'));
  });
}
