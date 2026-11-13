import 'package:shamsi_date/shamsi_date.dart';

import 'persian.dart';

/// Iran has no DST; fixed UTC+03:30.
const _tehranOffset = Duration(hours: 3, minutes: 30);

/// DateTime -> "YYYY/MM/DD" Jalali in Asia/Tehran with Persian digits.
String toJalali(DateTime date) {
  final t = date.toUtc().add(_tehranOffset);
  final j = Gregorian(t.year, t.month, t.day).toJalali();
  String two(int n) => n.toString().padLeft(2, '0');
  return toPersianDigits('${j.year}/${two(j.month)}/${two(j.day)}');
}
