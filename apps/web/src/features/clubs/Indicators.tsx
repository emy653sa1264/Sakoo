import type { CertificateIndicatorValue } from '@seko/shared';
import { faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

/** «۱۲۰ بار» · «۴۵°» · free text. */
export function indicatorText(i: Pick<CertificateIndicatorValue, 'type' | 'unit' | 'value'>): string {
  if (typeof i.value === 'string') return i.value;
  if (i.type === 'angle') return `${faNum(i.value)}°`;
  return i.unit ? `${faNum(i.value)} ${i.unit}` : faNum(i.value);
}

/** Measured values of a certificate (public verify page and the certificate itself). */
export function IndicatorList({ items, className }: { items?: CertificateIndicatorValue[]; className?: string }) {
  if (!items?.length) return null;
  return (
    <dl aria-label="شاخص‌های ثبت‌شده" className={cn('grid grid-cols-2 gap-3 sm:grid-cols-3', className)}>
      {items.map((i) => (
        <div key={i.key} className="rounded-[14px] border border-line bg-white/70 px-4 py-3">
          <dt className="text-[12px] text-ink-2">{i.label}</dt>
          <dd className="mt-1 text-xl leading-tight font-black text-ink">{indicatorText(i)}</dd>
        </div>
      ))}
    </dl>
  );
}
