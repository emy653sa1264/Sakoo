/**
 * Required-field convention: a red asterisk after the label, drawn with CSS so it is not part of the label's text (the
 * field's accessible name stays «نام», not «نام*»). Screen readers learn it is required from `aria-required` on the
 * control instead. Optional fields say «(اختیاری)». A form with only one or two obviously required fields (login,
 * OTP) uses neither.
 *
 * Usage: `<label className={cn('…', required && REQUIRED_LABEL)}>` plus `aria-required` on the input.
 */
export const REQUIRED_LABEL = "after:ms-0.5 after:font-bold after:text-danger after:content-['*']";
