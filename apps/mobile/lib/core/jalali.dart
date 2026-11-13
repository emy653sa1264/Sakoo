import 'package:shamsi_date/shamsi_date.dart';

import 'persian.dart';

/// Tehran time is a FIXED +03:30 offset in both clients (no tz database dependence), so the
/// admin and mobile twins agree on every instant. Iran abolished DST in 2022, so this is exact
/// for 2022+; pre-2022 summer instants deliberately show the non-DST day in both clients.
/// Revisit if legacy pre-2022 history is imported or Iran reintroduces DST.
const _tehranOffset = Duration(hours: 3, minutes: 30);

/// DateTime -> "YYYY/MM/DD" Jalali at fixed UTC+03:30 with Persian digits.
String toJalali(DateTime date) {
  final t = date.toUtc().add(_tehranOffset);
  final j = Gregorian(t.year, t.month, t.day).toJalali();
  String two(int n) => n.toString().padLeft(2, '0');
  return toPersianDigits('${j.year}/${two(j.month)}/${two(j.day)}');
}
