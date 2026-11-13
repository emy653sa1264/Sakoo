import 'package:flutter_test/flutter_test.dart';
import 'package:sakko/core/jalali.dart';

void main() {
  test(
    'converts Nowruz 1404',
    () => expect(toJalali(DateTime.utc(2025, 3, 21, 12)), '۱۴۰۴/۰۱/۰۱'),
  );
  test(
    'uses Asia/Tehran (20:30Z on 20 Mar is already 21 Mar in Tehran)',
    () => expect(toJalali(DateTime.utc(2025, 3, 20, 20, 30)), '۱۴۰۴/۰۱/۰۱'),
  );
  test(
    'just before Tehran midnight is still the previous day',
    () => expect(toJalali(DateTime.utc(2025, 3, 20, 20, 29)), '۱۴۰۳/۱۲/۳۰'),
  );
  test(
    'Esfand 30 of a leap year',
    () => expect(toJalali(DateTime.utc(2025, 3, 20, 12)), '۱۴۰۳/۱۲/۳۰'),
  );
  test(
    'fixed +03:30 offset, even for a pre-2022 summer instant (shared vector)',
    () => expect(toJalali(DateTime.utc(2021, 6, 1, 19, 45)), '۱۴۰۰/۰۳/۱۱'),
  );
}
