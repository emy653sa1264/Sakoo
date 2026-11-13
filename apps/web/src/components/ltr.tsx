import { toPersianDigits } from '@sakko/web-common';

/**
 * LTR island inside RTL text. Default: Persian digits. `latin` keeps the string exactly as given
 * (tabular numerals) for values people copy or compare, such as a national ID or mobile on the detail page.
 */
export function Ltr({ children, latin = false }: { children: string; latin?: boolean }) {
  return (
    <bdi dir="ltr" className={latin ? 'tabular-nums' : undefined}>
      {latin ? children : toPersianDigits(children)}
    </bdi>
  );
}
