import { isValidSheba, normalizePersianText, WALLET_LIMITS, WalletEntryKind, WalletEntryKindLabels } from '@seko/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, Banknote, Loader2, ReceiptText, WalletCards } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Field } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  commerceKeys,
  fetchMyWithdrawals,
  fetchTransactions,
  fetchWallet,
  requestWithdrawal,
  startTopup,
  type WalletEntryDto,
} from '@/features/commerce/api';
import { formatShebaInput, groupDigits } from '@/features/commerce/money';
import { MoneyInput } from '@/features/commerce/MoneyInput';
import { goToGateway } from '@/features/commerce/redirect';
import { card, PageTitle, WithdrawalStatusBadge } from '@/features/commerce/ui';
import { faDate, faMoney, faNum, faTime } from '@/lib/format';
import { cn } from '@/lib/utils';

const PRESETS = [
  { amount: 100_000, label: '۱۰۰ هزار تومان' },
  { amount: 200_000, label: '۲۰۰ هزار تومان' },
  { amount: 500_000, label: '۵۰۰ هزار تومان' },
  { amount: 1_000_000, label: '۱ میلیون تومان' },
];

/** Signed amount; the number is bidi-isolated (LRI…PDI) so the sign stays on its left inside RTL text. */
const signed = (n: number) => `\u2066${n >= 0 ? '+' : '−'}${groupDigits(Math.abs(n))}\u2069 تومان`;
const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'خطای غیرمنتظره‌ای رخ داد.');

function BalanceCard() {
  const wallet = useQuery({ queryKey: commerceKeys.wallet, queryFn: fetchWallet });
  return (
    <section aria-label="موجودی" className="relative overflow-hidden rounded-card bg-navy p-6 text-white sm:p-7">
      <svg viewBox="0 0 200 110" className="pointer-events-none absolute -bottom-6 -left-8 hidden w-56 opacity-25 sm:block" aria-hidden="true">
        <path d="M10 105 A90 90 0 0 1 190 105" fill="none" stroke="#3A47E8" strokeWidth="14" strokeLinecap="round" />
        <path d="M10 105 A90 90 0 0 1 150 28" fill="none" stroke="#E8A317" strokeWidth="14" strokeLinecap="round" />
      </svg>
      <div className="flex items-center gap-2 text-sm text-white/70">
        <WalletCards className="size-4" aria-hidden="true" />
        موجودی قابل استفاده
      </div>
      <div className="mt-4 flex flex-wrap items-baseline gap-2">
        {wallet.data ? (
          <span data-testid="wallet-balance" className="text-[40px] leading-none font-black sm:text-[44px]">
            {groupDigits(wallet.data.balance)}
          </span>
        ) : (
          <Skeleton className="h-11 w-48 bg-white/10" />
        )}
        <span className="text-base text-white/70">تومان</span>
      </div>
      <p className="relative mt-5 max-w-sm text-[13px] leading-6 text-white/60">
        شهریه، خرید از فروشگاه و هزینهٔ کلوب‌ها از همین موجودی پرداخت می‌شود. همهٔ تراکنش‌ها در دفتر زیر ثبت می‌شوند.
      </p>
    </section>
  );
}

function TopupCard() {
  const [amount, setAmount] = useState<number | null>(null);
  const [error, setError] = useState<string>();
  const topup = useMutation({
    mutationFn: startTopup,
    onSuccess: (r) => goToGateway(r.redirectUrl),
    onError: (e) => setError(errMsg(e)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!amount) return setError('مبلغ شارژ را وارد کنید.');
    if (amount < WALLET_LIMITS.minTopup) return setError(`حداقل مبلغ شارژ ${groupDigits(WALLET_LIMITS.minTopup)} تومان است.`);
    if (amount > WALLET_LIMITS.maxTopup) return setError(`حداکثر مبلغ شارژ ${groupDigits(WALLET_LIMITS.maxTopup)} تومان است.`);
    setError(undefined);
    topup.mutate(amount);
  };
  return (
    <form aria-label="شارژ کیف پول" onSubmit={submit} noValidate className={cn(card, 'flex flex-col p-5 sm:p-6')}>
      <h2 className="text-lg font-extrabold text-ink">شارژ کیف پول</h2>
      <p className="mt-1 text-[13px] text-ink-2">پرداخت امن از درگاه زیبال؛ پس از پرداخت به همین صفحه برمی‌گردید.</p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {PRESETS.map((p) => (
          <button
            key={p.amount}
            type="button"
            onClick={() => {
              setAmount(p.amount);
              setError(undefined);
            }}
            aria-pressed={amount === p.amount}
            className={cn(
              'h-11 rounded-control border text-sm font-bold transition-colors',
              amount === p.amount ? 'border-primary bg-primary-50 text-primary' : 'border-line bg-white text-ink hover:bg-surface',
            )}
          >
            {p.label}
          </button>
        ))}
      </div>
      <Field label="مبلغ شارژ" error={error} hint={`از ${groupDigits(WALLET_LIMITS.minTopup)} تا ${groupDigits(WALLET_LIMITS.maxTopup)} تومان`} className="mt-4">
        {(p) => <MoneyInput {...p} value={amount} placeholder="مبلغ دلخواه" onChange={(n) => (setAmount(n), setError(undefined))} />}
      </Field>
      <Button type="submit" className="mt-5 w-full" aria-busy={topup.isPending || undefined} disabled={topup.isPending}>
        {topup.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
        پرداخت و شارژ{amount ? ` ${faMoney(amount)}` : ''}
      </Button>
    </form>
  );
}

type Direction = 'all' | 'in' | 'out';
const DIRECTIONS: { v: Direction; label: string }[] = [
  { v: 'all', label: 'همه' },
  { v: 'in', label: 'واریز' },
  { v: 'out', label: 'برداشت' },
];

function LedgerRow({ e }: { e: WalletEntryDto }) {
  const credit = e.amount >= 0;
  return (
    <li className="flex flex-wrap items-center gap-3 py-3.5">
      <span className={cn('grid size-10 shrink-0 place-items-center rounded-full', credit ? 'bg-success-50 text-success' : 'bg-danger-50 text-danger')}>
        {credit ? <ArrowDownLeft className="size-4" aria-hidden="true" /> : <ArrowUpRight className="size-4" aria-hidden="true" />}
      </span>
      <div className="min-w-0 flex-1 basis-24">
        <div className="text-sm font-bold text-ink [overflow-wrap:anywhere]">{faNum(e.description)}</div>
        <div className="mt-0.5 text-xs text-ink-2">
          {WalletEntryKindLabels[e.kind]} · {faDate(e.createdAt)} · {faTime(e.createdAt)}
        </div>
      </div>
      <div className="ms-auto shrink-0 text-end">
        <div className={cn('text-sm font-extrabold whitespace-nowrap', credit ? 'text-success' : 'text-ink')}>{signed(e.amount)}</div>
        <div className="mt-0.5 text-[11px] text-ink-2">مانده {groupDigits(e.balanceAfter)}</div>
      </div>
    </li>
  );
}

function Ledger() {
  const [dir, setDir] = useState<Direction>('all');
  const [kind, setKind] = useState<WalletEntryKind | ''>('');
  const q = useInfiniteQuery({
    queryKey: ['wallet', 'transactions'],
    queryFn: ({ pageParam }) => fetchTransactions(pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.limit < last.total ? last.page + 1 : undefined),
  });
  const all = q.data?.pages.flatMap((p) => p.items) ?? [];
  const rows = all.filter((e) => (dir === 'all' || (dir === 'in' ? e.amount >= 0 : e.amount < 0)) && (!kind || e.kind === kind));
  return (
    <section aria-label="تراکنش‌ها" className={cn(card, 'p-5 sm:p-6')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold text-ink">تراکنش‌ها</h2>
        <div className="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="جهت تراکنش" className="flex flex-wrap rounded-pill bg-surface p-1">
            {DIRECTIONS.map((d) => (
              <button
                key={d.v}
                type="button"
                role="radio"
                aria-checked={dir === d.v}
                onClick={() => setDir(d.v)}
                className={cn('h-8 rounded-pill px-3.5 text-[13px] font-bold', dir === d.v ? 'bg-white text-primary shadow-sm' : 'text-ink-2')}
              >
                {d.label}
              </button>
            ))}
          </div>
          <select
            aria-label="نوع تراکنش"
            value={kind}
            onChange={(e) => setKind(e.target.value as WalletEntryKind | '')}
            className="h-10 rounded-pill border border-line bg-white px-3 text-[13px] font-semibold text-ink"
          >
            <option value="">نوع: همه</option>
            {Object.values(WalletEntryKind).map((k) => (
              <option key={k} value={k}>
                {WalletEntryKindLabels[k]}
              </option>
            ))}
          </select>
        </div>
      </div>
      {q.isLoading ? (
        <div className="mt-4 space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : q.isError ? (
        <p className="mt-4 text-sm text-danger">{errMsg(q.error)}</p>
      ) : rows.length === 0 ? (
        <EmptyState
          className="mt-4"
          icon={ReceiptText}
          title={all.length ? 'تراکنشی با این فیلتر نیست' : 'هنوز تراکنشی ندارید'}
          description={all.length ? 'فیلتر را تغییر دهید.' : 'با شارژ کیف پول، اولین تراکنش اینجا ثبت می‌شود.'}
        />
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {rows.map((e) => (
            <LedgerRow key={e.id} e={e} />
          ))}
        </ul>
      )}
      {q.hasNextPage && (
        <Button variant="outline" className="mt-3 w-full" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          {q.isFetchingNextPage && <Loader2 className="animate-spin" aria-hidden="true" />}
          تراکنش‌های قدیمی‌تر
        </Button>
      )}
    </section>
  );
}

function WithdrawalCard() {
  const qc = useQueryClient();
  const wallet = useQuery({ queryKey: commerceKeys.wallet, queryFn: fetchWallet });
  const mine = useQuery({ queryKey: commerceKeys.withdrawals, queryFn: fetchMyWithdrawals });
  const [amount, setAmount] = useState<number | null>(null);
  const [sheba, setSheba] = useState('');
  const [holder, setHolder] = useState('');
  const [errors, setErrors] = useState<{ amount?: string; sheba?: string; holder?: string; form?: string }>({});
  const [done, setDone] = useState(false);
  const m = useMutation({
    mutationFn: requestWithdrawal,
    onSuccess: () => {
      setAmount(null);
      setSheba('');
      setHolder('');
      setDone(true);
      qc.invalidateQueries({ queryKey: ['wallet'] });
    },
    onError: (e) => setErrors({ form: errMsg(e) }),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!amount) next.amount = 'مبلغ برداشت را وارد کنید.';
    else if (amount < WALLET_LIMITS.minWithdrawal) next.amount = `حداقل مبلغ برداشت ${groupDigits(WALLET_LIMITS.minWithdrawal)} تومان است.`;
    else if (wallet.data && amount > wallet.data.balance) next.amount = 'مبلغ برداشت از موجودی بیشتر است.';
    const s = formatShebaInput(sheba);
    if (!isValidSheba(s)) next.sheba = 'شماره شبا معتبر نیست. شبا با IR شروع می‌شود و ۲۴ رقم دارد.';
    const h = normalizePersianText(holder).trim();
    if (h.length < 3) next.holder = 'نام صاحب حساب را وارد کنید.';
    setErrors(next);
    setDone(false);
    if (Object.keys(next).length) return;
    m.mutate({ amount: amount!, sheba: s, accountHolder: h });
  };

  return (
    <section className={cn(card, 'p-5 sm:p-6')}>
      <form aria-label="درخواست برداشت" onSubmit={submit} noValidate>
        <h2 className="text-lg font-extrabold text-ink">برداشت به حساب بانکی</h2>
        <p className="mt-1 text-[13px] leading-6 text-ink-2">
          مبلغ هنگام ثبت درخواست از موجودی کسر و نگه داشته می‌شود؛ اگر درخواست رد شود، به کیف پول برمی‌گردد.
        </p>
        <div className="mt-4 space-y-4">
          <Field label="مبلغ برداشت" required error={errors.amount} hint={`حداقل ${faMoney(WALLET_LIMITS.minWithdrawal)}`}>
            {(p) => <MoneyInput {...p} value={amount} onChange={setAmount} />}
          </Field>
          <Field label="شماره شبا" required error={errors.sheba} hint="با IR شروع می‌شود و ۲۴ رقم دارد.">
            {(p) => (
              <Input
                {...p}
                dir="ltr"
                inputMode="text"
                autoComplete="off"
                placeholder="IR"
                maxLength={40}
                value={sheba}
                onChange={(e) => setSheba(e.target.value)}
                onBlur={() => sheba && setSheba(formatShebaInput(sheba))}
                className="h-12 text-end font-semibold tracking-wide"
              />
            )}
          </Field>
          <Field label="نام صاحب حساب" required error={errors.holder}>
            {(p) => <Input {...p} maxLength={80} value={holder} onChange={(e) => setHolder(e.target.value)} className="h-12" />}
          </Field>
        </div>
        {errors.form && (
          <p role="alert" className="mt-3 text-[13px] text-danger">
            {errors.form}
          </p>
        )}
        {done && (
          <p role="status" className="mt-3 rounded-control bg-success-50 px-3 py-2 text-[13px] font-semibold text-success">
            درخواست برداشت ثبت شد و پس از بررسی واریز می‌شود.
          </p>
        )}
        <Button type="submit" variant="navy" className="mt-5 w-full" disabled={m.isPending} aria-busy={m.isPending || undefined}>
          {m.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Banknote aria-hidden="true" />}
          ثبت درخواست برداشت
        </Button>
      </form>

      <h3 className="mt-7 text-sm font-extrabold text-ink">درخواست‌های من</h3>
      {mine.data && mine.data.items.length === 0 && <p className="mt-2 text-[13px] text-ink-2">هنوز درخواستی ثبت نکرده‌اید.</p>}
      <ul className="mt-2 divide-y divide-line">
        {mine.data?.items.map((w) => (
          <li key={w.id} className="py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-extrabold text-ink">{faMoney(w.amount)}</span>
              <WithdrawalStatusBadge status={w.status} />
            </div>
            <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs text-ink-2">
              <span dir="ltr">{faNum(w.sheba.replace(/(.{4})/g, '$1 ').trim())}</span>
              <span>{faDate(w.createdAt)}</span>
            </div>
            {w.status === 'rejected' && w.adminNote && <p className="mt-1.5 rounded-control bg-danger-50 px-3 py-2 text-xs text-danger">{w.adminNote}</p>}
            {w.status === 'approved' && w.bankRef && <p className="mt-1 text-xs text-ink-2">کد پیگیری بانک: {faNum(w.bankRef)}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** `<role>/wallet` — balance, top-up, ledger and withdrawals (spec §7). */
export default function WalletPage() {
  return (
    <div className="space-y-5">
      <PageTitle title="کیف پول" subtitle="موجودی، شارژ، تراکنش‌ها و برداشت" />
      <div className="grid gap-5 *:min-w-0 lg:grid-cols-[1.25fr_1fr]">
        <BalanceCard />
        <TopupCard />
      </div>
      <div className="grid items-start gap-5 *:min-w-0 lg:grid-cols-[1.25fr_1fr]">
        <Ledger />
        <WithdrawalCard />
      </div>
    </div>
  );
}
