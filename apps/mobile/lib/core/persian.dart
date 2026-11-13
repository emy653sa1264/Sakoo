const _persianDigits = '۰۱۲۳۴۵۶۷۸۹';

/// Converts Latin 0-9 only; everything else (incl. Arabic-Indic digits) is untouched.
String toPersianDigits(String input) => input.replaceAllMapped(
  RegExp('[0-9]'),
  (m) => _persianDigits[int.parse(m[0]!)],
);

/// Largest integer exactly representable as a JS number; mirrors the admin twin's limit.
const _maxSafeInteger = 9007199254740991;

/// Integer toman amount -> "۱۰۰٬۰۰۰ تومان" (thousands separator U+066C).
/// Throws [RangeError] when |amount| > 2^53-1 (same as the admin twin).
String formatToman(int amountToman) {
  if (amountToman.abs() > _maxSafeInteger) {
    throw RangeError('formatToman expects a safe integer, got $amountToman');
  }
  final grouped = amountToman.abs().toString().replaceAllMapped(
    RegExp(r'\B(?=(\d{3})+(?!\d))'),
    (_) => '٬',
  );
  return '${amountToman < 0 ? '-' : ''}${toPersianDigits(grouped)} تومان';
}
