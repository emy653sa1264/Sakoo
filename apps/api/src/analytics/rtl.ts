import { toPersianDigits } from '@seko/shared';

export interface Run {
  text: string;
  /** True for Persian text (the shaper reverses it itself), false for numbers / Latin. */
  rtl: boolean;
}

const ARABIC_SCRIPT = /[؀-ۿ]/;
/** A number or Latin token: starts and ends with an alphanumeric (or %), may contain separators in between. */
const LTR_RUN = /[A-Za-z0-9۰-۹٠-٩](?:[A-Za-z0-9۰-۹٠-٩ ,.:/\-_@٬٫]*[A-Za-z0-9۰-۹٠-٩%٪])?/g;
const MIRROR: Record<string, string> = { '(': ')', ')': '(', '[': ']', ']': '[', '«': '»', '»': '«' };

/**
 * Splits `text` (logical order) into runs and returns them in VISUAL order, left to right, for a right-to-left line.
 *
 * pdfkit's shaper (fontkit) joins Arabic-script letters and reverses every Arabic-script run it is given, but it
 * neither orders mixed runs nor keeps numbers left-to-right. So numbers are fed pre-reversed (the shaper reverses
 * them back) and Persian runs as they are; the caller places the runs side by side in the returned order.
 */
export function visualRuns(text: string): Run[] {
  const logical: Run[] = [];
  let last = 0;
  for (const m of text.matchAll(LTR_RUN)) {
    const at = m.index ?? 0;
    if (at > last) logical.push({ text: text.slice(last, at), rtl: true });
    logical.push({ text: m[0], rtl: false });
    last = at + m[0].length;
  }
  if (last < text.length) logical.push({ text: text.slice(last), rtl: true });

  return logical
    .map<Run>((r) => {
      if (r.rtl) return { rtl: true, text: [...r.text].map((c) => MIRROR[c] ?? c).join('') };
      // Digits/separators of a number run are Arabic-script glyphs: reverse so the shaper restores the order.
      return ARABIC_SCRIPT.test(r.text) ? { rtl: false, text: [...r.text].reverse().join('') } : r;
    })
    .reverse();
}

/** Persian digits and the Persian thousands separator for numbers shown in the PDF. */
export const pdfNumber = (n: number): string => toPersianDigits(Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '٬'));
export const pdfPercent = (n: number): string => `${toPersianDigits((Math.round(n * 1000) / 10).toString().replace('.', '٫'))}٪`;
