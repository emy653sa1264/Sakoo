const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Converts Latin 0-9 only; everything else (incl. Arabic-Indic digits) is untouched. */
export function toPersianDigits(input: string): string {
  return input.replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

/** Persian (۰-۹) and Arabic-Indic (٠-٩) digits -> Latin; everything else untouched. Twin of the API rule. */
export function normalizeDigits(input: string): string {
  return input.replace(/[۰-۹٠-٩]/g, (c) => {
    const code = c.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

/**
 * Integer toman amount -> "۱۰۰٬۰۰۰ تومان". -0 prints as zero.
 * Throws RangeError for non-integers, NaN, ±Infinity and |amount| > 2^53-1 (mirrors Dart).
 */
export function formatToman(amountToman: number): string {
  if (!Number.isSafeInteger(amountToman)) {
    throw new RangeError(`formatToman expects a safe integer, got ${amountToman}`);
  }
  const amount = amountToman === 0 ? 0 : amountToman; // normalise -0
  const grouped = Math.abs(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
  return `${amount < 0 ? '-' : ''}${toPersianDigits(grouped)} تومان`;
}

// Tehran time is a FIXED +03:30 offset in both clients (no tzdata/ICU zone dependence), so the
// admin and mobile twins agree on every instant. Iran abolished DST in 2022, so this is exact
// for 2022+; pre-2022 summer instants deliberately show the non-DST day in both clients.
// Revisit if legacy pre-2022 history is imported or Iran reintroduces DST.
const TEHRAN_OFFSET_MS = (3 * 60 + 30) * 60 * 1000;

const jalaliParts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  timeZone: 'UTC',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  numberingSystem: 'latn',
});

/** Date -> "YYYY/MM/DD" Jalali at fixed UTC+03:30 with Persian digits. */
export function toJalali(date: Date): string {
  const p = Object.fromEntries(
    jalaliParts.formatToParts(new Date(date.getTime() + TEHRAN_OFFSET_MS)).map((x) => [x.type, x.value]),
  );
  return toPersianDigits(`${p.year}/${p.month}/${p.day}`);
}
