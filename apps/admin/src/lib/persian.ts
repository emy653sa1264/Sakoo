const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Converts Latin 0-9 only; everything else (incl. Arabic-Indic digits) is untouched. */
export function toPersianDigits(input: string): string {
  return input.replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

/** Integer toman amount -> "۱۰۰٬۰۰۰ تومان". Throws RangeError for non-integers, NaN, ±Infinity, -0. */
export function formatToman(amountToman: number): string {
  if (!Number.isInteger(amountToman) || Object.is(amountToman, -0)) {
    throw new RangeError(`formatToman expects an integer, got ${amountToman}`);
  }
  const grouped = Math.abs(amountToman)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
  return `${amountToman < 0 ? '-' : ''}${toPersianDigits(grouped)} تومان`;
}

const jalaliParts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  timeZone: 'Asia/Tehran',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  numberingSystem: 'latn',
});

/** Date -> "YYYY/MM/DD" Jalali in Asia/Tehran with Persian digits. */
export function toJalali(date: Date): string {
  const p = Object.fromEntries(
    jalaliParts.formatToParts(date).map((x) => [x.type, x.value]),
  );
  return toPersianDigits(`${p.year}/${p.month}/${p.day}`);
}
