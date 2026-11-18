import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CreditCard, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { bookingKeys, createBooking, faIsoDate, fetchAvailability, fetchQuote, type PayWith } from '@/features/bookings/api';
import { goToGateway } from '@/features/commerce/redirect';
import { commerceKeys, fetchWallet } from '@/features/commerce/api';
import { fetchSpace, spaceKeys } from '@/features/spaces/api';
import { ApiError } from '@/lib/api';
import { faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import { WRAP } from '../spaces/parts';

/** /spaces/:id/book?date=&start=&units= — design 02 «تأیید و پرداخت»: summary, server price breakdown, payment method. */
export default function CheckoutPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const date = params.get('date') ?? '';
  const start = params.get('start') ?? '';
  const units = Math.min(Math.max(Number(params.get('units')) || 1, 1), 4);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [payWith, setPayWith] = useState<PayWith>('wallet');
  const [error, setError] = useState<string>();

  const space = useQuery({ queryKey: spaceKeys.detail(id), queryFn: () => fetchSpace(id) });
  const avail = useQuery({ queryKey: bookingKeys.availability(id, date), queryFn: () => fetchAvailability(id, date), enabled: !!date });
  const wallet = useQuery({ queryKey: commerceKeys.wallet, queryFn: fetchWallet });

  const slots = avail.data?.[0]?.slots ?? [];
  const first = slots.findIndex((s) => s.start === start);
  const covered = first < 0 ? [] : slots.slice(first, first + units);
  const valid = covered.length === units && covered.every((s) => s.state === 'free');
  const listTotal = covered.reduce((s, x) => s + x.price, 0);
  // The payable amount is the server's quote (offer, coupon); the slot sum is only the fallback while it loads.
  const quote = useQuery({
    queryKey: bookingKeys.quote(id, date, start, units),
    queryFn: () => fetchQuote({ spaceId: id, date, start, units }),
    enabled: valid,
  });
  const price = quote.data?.breakdown ?? { originalPrice: listTotal, clubDiscount: 0, couponDiscount: 0, totalDiscount: 0, finalPayable: listTotal };
  const total = price.finalPayable;
  const end = covered[covered.length - 1]?.end;
  const balance = wallet.data?.balance ?? 0;
  const short = payWith === 'wallet' && wallet.isSuccess && balance < total;

  const pay = useMutation({
    mutationFn: () => createBooking({ spaceId: id, date, start, units, payWith }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: bookingKeys.all });
      qc.invalidateQueries({ queryKey: commerceKeys.wallet });
      if ('redirectUrl' in r) return goToGateway(r.redirectUrl);
      toast.success('رزرو شما ثبت شد.');
      navigate('/bookings');
    },
    onError: (e) => {
      setError((e as Error).message);
      if (e instanceof ApiError && e.status === 409) qc.invalidateQueries({ queryKey: bookingKeys.availability(id, date) });
    },
  });

  if (space.isLoading || avail.isLoading) return <div className={cn(WRAP, 'py-8')}><Skeleton className="h-72 rounded-card" /></div>;
  const s = space.data;
  return (
    <div className={cn(WRAP, 'max-w-xl py-6 sm:py-10')}>
      <Link to={`/spaces/${encodeURIComponent(id)}`} className="inline-flex items-center gap-1 text-sm font-bold text-primary">
        <ArrowRight className="size-4" aria-hidden="true" />
        بازگشت به فضا
      </Link>
      <h1 className="mt-3 text-[26px] font-extrabold text-ink">تأیید و پرداخت</h1>

      {!s ? (
        <p className="mt-4 text-sm text-danger">فضا پیدا نشد.</p>
      ) : (
        <>
          <section className="mt-4 rounded-card border border-line bg-white p-4" aria-label="خلاصهٔ رزرو">
            <p className="text-[17px] font-extrabold text-ink">{s.name}{s.clubName && <span className="font-bold text-ink-2"> · {s.clubName}</span>}</p>
            <p className="mt-1 text-sm text-ink-2">
              {faIsoDate(date)} · {faNum(start)}{end ? ` – ${faNum(end)}` : ''}{s.pricingType === 'hourly' ? ` (${faNum(units)} ساعت)` : ''}
            </p>
          </section>

          {!valid && (
            <p role="alert" className="mt-3 rounded-control bg-danger/10 p-3 text-sm font-bold text-danger">
              این زمان دیگر در دسترس نیست.{' '}
              <Link to={`/spaces/${encodeURIComponent(id)}`} className="underline">انتخاب ساعت دیگر</Link>
            </p>
          )}

          <section className="mt-4 rounded-card border border-line bg-white p-4" aria-label="جزئیات قیمت">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-ink-2">قیمت اصلی</dt><dd className="font-bold text-ink">{faMoney(price.originalPrice)}</dd></div>
              {price.clubDiscount > 0 && (
                <div className="flex justify-between"><dt className="text-ink-2">تخفیف ویژه</dt><dd className="font-bold text-danger">{`−${faMoney(price.clubDiscount)}`}</dd></div>
              )}
              {price.couponDiscount > 0 && (
                <div className="flex justify-between"><dt className="text-ink-2">کد تخفیف</dt><dd className="font-bold text-danger">{`−${faMoney(price.couponDiscount)}`}</dd></div>
              )}
              {price.totalDiscount === 0 && <div className="flex justify-between"><dt className="text-ink-2">تخفیف</dt><dd className="font-bold text-ink">{faMoney(0)}</dd></div>}
              <div className="flex items-baseline justify-between border-t border-dashed border-line pt-3">
                <dt className="font-extrabold text-ink">مبلغ قابل پرداخت</dt>
                <dd className="text-[22px] font-extrabold text-primary">{faMoney(total)}</dd>
              </div>
            </dl>
          </section>

          <h2 className="mt-5 text-sm font-extrabold text-ink">روش پرداخت</h2>
          <div role="radiogroup" aria-label="روش پرداخت" className="mt-2 space-y-2">
            {(
              [
                ['wallet', 'کیف پول', Wallet, wallet.isSuccess ? `موجودی ${faMoney(balance)}` : ''],
                ['gateway', 'درگاه بانکی (زیبال)', CreditCard, ''],
              ] as const
            ).map(([v, label, Icon, sub]) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={payWith === v}
                onClick={() => { setPayWith(v); setError(undefined); }}
                className={cn('flex w-full items-center justify-between gap-3 rounded-card border-2 bg-white p-4 text-start', payWith === v ? 'border-primary' : 'border-line')}
              >
                <span className="flex items-center gap-2 font-extrabold text-ink"><Icon className="size-4" aria-hidden="true" />{label}</span>
                <span className="text-[13px] text-ink-2">{sub}</span>
              </button>
            ))}
          </div>
          {short && <p className="mt-2 text-sm font-bold text-danger">موجودی کافی نیست؛ کیف پول را شارژ کنید یا از درگاه بانکی پرداخت کنید.</p>}
          {error && (
            <p role="alert" className="mt-3 rounded-control bg-danger/10 p-3 text-sm font-bold text-danger">
              {error}{' '}
              <Link to={`/spaces/${encodeURIComponent(id)}`} className="underline">انتخاب ساعت دیگر</Link>
            </p>
          )}
          <p className="mt-3 text-[13px] leading-6 text-ink-2">رزرو پس از ثبت برای مدت کوتاهی برای شما نگه داشته می‌شود. لغو رایگان تا مهلت تعیین‌شده پیش از شروع ممکن است.</p>
          <Button type="button" size="lg" className="mt-4 w-full" disabled={!valid || short || pay.isPending} onClick={() => { setError(undefined); pay.mutate(); }}>
            پرداخت {faMoney(total)}
          </Button>
        </>
      )}
    </div>
  );
}
