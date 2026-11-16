import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CircleX, Clock3, SearchX } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AuthShell } from '@/components/auth/AuthShell';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { commerceKeys, fetchPayment, type PaymentDto } from '@/features/commerce/api';
import { useAuth } from '@/lib/auth';
import { faDate, faMoney, faNum, faTime } from '@/lib/format';
import { homePathFor, NAV, ROLE_BASE } from '@/lib/nav';
import { cn } from '@/lib/utils';

const PURPOSE: Record<string, string> = {
  wallet_topup: 'شارژ کیف پول',
  shop_order: 'خرید از فروشگاه',
  tuition: 'پرداخت شهریه',
  club_fee: 'هزینهٔ عضویت کلوب',
};

function Result({ tone, icon: Icon, title, text, children }: { tone: 'success' | 'danger' | 'warning' | 'neutral'; icon: typeof CircleCheck; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center sm:px-10">
      <span
        className={cn(
          'grid size-20 place-items-center rounded-full',
          tone === 'success' && 'bg-success-50 text-success',
          tone === 'danger' && 'bg-danger-50 text-danger',
          tone === 'warning' && 'bg-warning-50 text-warning',
          tone === 'neutral' && 'bg-surface text-ink-2',
        )}
      >
        <Icon className="size-10" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <h1 className="mt-5 text-2xl font-extrabold text-ink">{title}</h1>
      <p className="mt-2 text-sm leading-7 text-ink-2">{text}</p>
      {children}
    </div>
  );
}

/** Where the user should go next. */
function useNextLinks(p: PaymentDto) {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const home = homePathFor(user);
  const roleArea = Object.values(ROLE_BASE).includes(home) && home !== ROLE_BASE.super_admin;
  const wallet = roleArea ? `${home}/wallet` : undefined;
  if (p.purpose === 'shop_order' && p.refId) {
    return p.status === 'paid'
      ? { to: `/shop/orders/${p.refId}`, label: 'پیگیری سفارش' }
      : { to: `/shop/orders/${p.refId}`, label: 'مشاهدهٔ سفارش و پرداخت دوباره' };
  }
  if (p.purpose === 'tuition' && roleArea && (home === ROLE_BASE.student || home === ROLE_BASE.parent)) {
    return { to: `${home}/payments`, label: p.status === 'paid' ? 'مشاهدهٔ شهریه‌ها' : 'بازگشت به شهریه‌ها' };
  }
  if (p.purpose === 'club_fee') {
    const slug = p.clubSlug ?? params.get('club');
    if (slug) {
      return { to: `/professional-clubs/${encodeURIComponent(slug)}/join`, label: p.status === 'paid' ? 'ادامهٔ عضویت در کلوب' : p.status === 'pending' ? 'بازگشت به کلوب' : 'پرداخت دوباره' };
    }
    const mine = `${home}/clubs`;
    const to = Object.values(NAV).some((items) => items.some((i) => i.to === mine)) ? mine : '/professional-clubs';
    return { to, label: p.status === 'paid' ? 'ادامهٔ عضویت در کلوب' : 'بازگشت به کلوب‌ها' };
  }
  if (p.purpose === 'wallet_topup' && wallet) return { to: wallet, label: p.status === 'paid' ? 'رفتن به کیف پول' : 'بازگشت به کیف پول' };
  return { to: user ? home : '/', label: 'بازگشت به پنل' };
}

function Details({ p }: { p: PaymentDto }) {
  const next = useNextLinks(p);
  const rows: [string, ReactNode][] = [
    ['بابت', PURPOSE[p.purpose] ?? p.description],
    ['مبلغ', faMoney(p.amount)],
    ...(p.refNumber ? ([['شمارهٔ پیگیری', <span dir="ltr">{faNum(p.refNumber)}</span>]] as [string, ReactNode][]) : []),
    ['زمان', `${faDate(p.paidAt ?? p.createdAt)} · ${faTime(p.paidAt ?? p.createdAt)}`],
  ];
  return (
    <>
      <dl className="mt-6 w-full divide-y divide-line rounded-card border border-line text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 px-4 py-3">
            <dt className="text-ink-2">{k}</dt>
            <dd className="font-bold text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <Button asChild size="lg" className="mt-6 w-full">
        <Link to={next.to}>{next.label}</Link>
      </Button>
    </>
  );
}

/**
 * /payments/result?paymentId&status&purpose — the gateway callback lands here (p7 ruling).
 * The query flags are never trusted: the page asks the server for the payment.
 */
export default function PaymentResultPage() {
  const [params] = useSearchParams();
  const id = params.get('paymentId') ?? '';
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: commerceKeys.payment(id),
    queryFn: () => fetchPayment(id),
    enabled: !!id,
    refetchInterval: (query) => (query.state.data?.status === 'pending' ? 3000 : false),
  });
  const status = q.data?.status;
  useEffect(() => {
    if (!status || status === 'pending') return;
    qc.invalidateQueries({ queryKey: ['wallet'] });
    qc.invalidateQueries({ queryKey: ['shop', 'orders'] });
    qc.invalidateQueries({ queryKey: ['tuition'] });
    qc.invalidateQueries({ queryKey: ['pro-clubs'] });
  }, [status, qc]);

  let body: ReactNode;
  if (!id || q.isError) {
    body = (
      <Result tone="neutral" icon={SearchX} title="پرداختی پیدا نشد" text={(q.error as Error | null)?.message ?? 'نشانی این صفحه کامل نیست.'}>
        <Button asChild variant="outline" className="mt-6">
          <Link to="/app">بازگشت به پنل</Link>
        </Button>
      </Result>
    );
  } else if (!q.data) {
    body = (
      <div className="flex flex-col items-center gap-4 px-6 py-10" role="status" aria-label="در حال بررسی پرداخت">
        <Skeleton className="size-20 rounded-full" />
        <Skeleton className="h-6 w-40" />
      </div>
    );
  } else if (q.data.status === 'paid') {
    body = (
      <Result tone="success" icon={CircleCheck} title="پرداخت موفق" text="پرداخت شما تأیید و ثبت شد.">
        <Details p={q.data} />
      </Result>
    );
  } else if (q.data.status === 'failed') {
    body = (
      <Result tone="danger" icon={CircleX} title="پرداخت ناموفق" text="اگر مبلغی از حساب شما کسر شده باشد، طی ۷۲ ساعت توسط بانک برمی‌گردد.">
        <Details p={q.data} />
      </Result>
    );
  } else if (q.data.status === 'expired') {
    body = (
      <Result tone="danger" icon={CircleX} title="مهلت پرداخت تمام شد" text="این پرداخت در مهلت ۳۰ دقیقه انجام نشد. در صورت نیاز دوباره پرداخت کنید.">
        <Details p={q.data} />
      </Result>
    );
  } else {
    body = (
      <Result tone="warning" icon={Clock3} title="در انتظار تأیید بانک" text="نتیجهٔ پرداخت هنوز از درگاه نرسیده است. این صفحه خودکار به‌روز می‌شود.">
        <Details p={q.data} />
      </Result>
    );
  }
  return <AuthShell>{body}</AuthShell>;
}
