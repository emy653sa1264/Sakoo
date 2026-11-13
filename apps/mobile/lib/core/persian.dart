const _persianDigits = '۰۱۲۳۴۵۶۷۸۹';

/// Converts Latin 0-9 only; everything else (incl. Arabic-Indic digits) is untouched.
String toPersianDigits(String input) => input.replaceAllMapped(
  RegExp('[0-9]'),
  (m) => _persianDigits[int.parse(m[0]!)],
);

/// Integer toman amount -> "۱۰۰٬۰۰۰ تومان" (thousands separator U+066C).
String formatToman(int amountToman) {
  final grouped = amountToman.abs().toString().replaceAllMapped(
    RegExp(r'\B(?=(\d{3})+(?!\d))'),
    (_) => '٬',
  );
  return '${amountToman < 0 ? '-' : ''}${toPersianDigits(grouped)} تومان';
}
