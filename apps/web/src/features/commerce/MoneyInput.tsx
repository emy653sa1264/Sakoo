import { toAsciiDigits } from '@seko/shared';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import { groupDigits, parseToman } from './money';

type Props = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & {
  value: number | null;
  onChange: (value: number | null) => void;
};

/**
 * Toman amount field: accepts Persian or Latin digits, shows grouped Persian digits, reports a whole number
 * (or null when empty). Non-digit keystrokes are dropped.
 */
export function MoneyInput({ value, onChange, className, ...props }: Props) {
  return (
    <div className="relative">
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        dir="ltr"
        {...props}
        value={value === null ? '' : groupDigits(value)}
        onChange={(e) => {
          const digits = toAsciiDigits(e.target.value).replace(/\D/g, '');
          onChange(digits ? parseToman(digits) : null);
        }}
        className={cn(
          'h-12 w-full rounded-control border border-line bg-white ps-16 pe-4 text-end text-base font-bold text-ink outline-none placeholder:font-normal placeholder:text-ink-2/60 focus:border-primary focus:ring-3 focus:ring-primary/20 aria-invalid:border-danger aria-invalid:ring-danger/20',
          className,
        )}
      />
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm text-ink-2">تومان</span>
    </div>
  );
}
