import type { BookingDto } from '@seko/shared';
import { Pill } from '@/features/commerce/ui';
import { bookingMeta, faIsoDate, faRange } from '@/features/bookings/api';
import { faMoney } from '@/lib/format';

export function BookingStatusPill({ b }: { b: Pick<BookingDto, 'status' | 'paymentStatus'> }) {
  const m = bookingMeta(b);
  return <Pill icon={m.icon} tone={m.tone}>{m.label}</Pill>;
}

/** `۲۵ آبان ۱۴۰۵ · ۱۸:۰۰ – ۱۹:۰۰ · ۳۰۰٬۰۰۰ تومان` */
export function bookingLine(b: BookingDto) {
  return `${faIsoDate(b.date)} · ${faRange(b.start, b.end)} · ${faMoney(b.price.finalPayable)}`;
}

/** Refund note of an ended booking. */
export function refundNote(b: BookingDto) {
  if (b.paymentStatus === 'refunded' && b.refundAmount) return `${faMoney(b.refundAmount)} به کیف پول برگشت`;
  if (b.status === 'cancelled' && b.paymentStatus === 'paid') return 'بدون بازپرداخت (لغو خارج از مهلت رایگان)';
  return undefined;
}
