import { toAsciiDigits, WalletEntryKind, WalletEntryKindLabels, type WithdrawalStatus } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpenText, Check, Inbox, Wallet, X } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  adminApproveWithdrawal,
  adminCommerceKeys,
  adminFetchLedger,
  adminFetchUserLedger,
  adminFetchWallets,
  adminFetchWithdrawals,
  adminRejectWithdrawal,
  type AdminWithdrawalDto,
  type UserSummary,
  type WalletEntryDto,
} from '@/features/commerce/api';
import { groupDigits } from '@/features/commerce/money';
import { WithdrawalStatusBadge } from '@/features/commerce/ui';
import { faDate, faMoney, faNum, faTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { AdminCard, AdminSearch, ConfirmDialog, errText, FilterSelect, LoadMore, TabBar, tableCls, usePagedList, useTab } from './parts';

const who = (u?: UserSummary) => u?.name ?? (u ? faNum(u.mobile) : '—');
const sheba = (s: string) => faNum(s.replace(/(.{4})/g, '$1 ').trim());
const signed = (n: number) => `\u2066${n >= 0 ? '+' : '−'}${groupDigits(Math.abs(n))}\u2069`;

function Loading() {
  return (
    <div className="space-y-2 p-4">
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-12" />
      ))}
    </div>
  );
}

/* ---------- requests ---------- */

const STATUS_TABS: { v: WithdrawalStatus | 'all'; label: string }[] = [
  { v: 'pending', label: 'در انتظار بررسی' },
  { v: 'approved', label: 'واریزشده' },
  { v: 'rejected', label: 'ردشده' },
  { v: 'all', label: 'همه' },
];

function Requests() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<WithdrawalStatus | 'all'>('pending');
  const q = usePagedList(adminCommerceKeys.withdrawals(status), (page) => adminFetchWithdrawals(status === 'all' ? undefined : status, page));
  const [approve, setApprove] = useState<AdminWithdrawalDto>();
  const [reject, setReject] = useState<AdminWithdrawalDto>();
  const [bankRef, setBankRef] = useState('');
  const [reason, setReason] = useState('');
  const done = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'withdrawals'] });
    qc.invalidateQueries({ queryKey: ['admin', 'wallets'] });
    setApprove(undefined);
    setReject(undefined);
    setBankRef('');
    setReason('');
  };
  const approveM = useMutation({ mutationFn: (w: AdminWithdrawalDto) => adminApproveWithdrawal(w.id, toAsciiDigits(bankRef).trim() || undefined), onSuccess: done });
  const rejectM = useMutation({ mutationFn: (w: AdminWithdrawalDto) => adminRejectWithdrawal(w.id, reason.trim()), onSuccess: done });

  return (
    <>
      <div role="radiogroup" aria-label="وضعیت درخواست" className="flex flex-wrap gap-2">
        {STATUS_TABS.map((t) => (
          <button
            key={t.v}
            type="button"
            role="radio"
            aria-checked={status === t.v}
            onClick={() => setStatus(t.v)}
            className={cn('h-9 rounded-pill border px-4 text-[13px] font-bold', status === t.v ? 'border-primary bg-primary-50 text-primary' : 'border-line bg-white text-ink-2')}
          >
            {t.label}
          </button>
        ))}
      </div>
      <AdminCard className="mt-4">
        {q.isLoading ? (
          <Loading />
        ) : q.isError ? (
          <p className="p-4 text-sm text-danger">{errText(q.error)}</p>
        ) : !q.data?.items.length ? (
          <EmptyState className="m-4" icon={Inbox} title={status === 'pending' ? 'درخواست بررسی‌نشده‌ای نیست' : 'موردی نیست'} />
        ) : (
          <table className={tableCls}>
            <thead className="bg-surface">
              <tr>
                <th>متقاضی</th>
                <th>مبلغ</th>
                <th>شبا و صاحب حساب</th>
                <th>تاریخ</th>
                <th>وضعیت</th>
                <th>
                  <span className="sr-only">اقدام</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {q.data.items.map((w) => (
                <tr key={w.id}>
                  <td className="max-md:w-full">
                    <div className="font-bold text-ink">{who(w.user)}</div>
                    {w.user && (
                      <div className="text-xs text-ink-2" dir="ltr">
                        {faNum(w.user.mobile)}
                      </div>
                    )}
                  </td>
                  <td className="font-extrabold whitespace-nowrap text-ink">{faMoney(w.amount)}</td>
                  <td className="max-md:w-full">
                    <div className="text-xs text-ink" dir="ltr">
                      {sheba(w.sheba)}
                    </div>
                    <div className="text-xs text-ink-2">{w.accountHolder}</div>
                  </td>
                  <td className="text-xs whitespace-nowrap text-ink-2">{faDate(w.createdAt)}</td>
                  <td>
                    <WithdrawalStatusBadge status={w.status} />
                    {w.adminNote && <div className="mt-1 max-w-56 text-xs text-ink-2">{w.adminNote}</div>}
                    {w.bankRef && <div className="mt-1 text-xs text-ink-2">پیگیری: {faNum(w.bankRef)}</div>}
                  </td>
                  <td className="max-md:w-full">
                    {w.status === 'pending' && (
                      <div className="flex gap-2 md:justify-end">
                        <Button size="sm" variant="outline" className="text-danger" onClick={() => setReject(w)}>
                          <X aria-hidden="true" />
                          رد
                        </Button>
                        <Button size="sm" onClick={() => setApprove(w)}>
                          <Check aria-hidden="true" />
                          تأیید و واریز
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <LoadMore list={q} />
      </AdminCard>

      <ConfirmDialog
        open={!!approve}
        onOpenChange={(o) => !o && setApprove(undefined)}
        title="ثبت واریز"
        description={approve ? `${faMoney(approve.amount)} به حساب ${approve.accountHolder} — پس از واریز بانکی تأیید کنید.` : undefined}
        confirmLabel="ثبت واریز"
        busy={approveM.isPending}
        error={approveM.error ? errText(approveM.error) : undefined}
        onConfirm={() => approve && approveM.mutate(approve)}
      >
        <label className="block space-y-2">
          <span className="text-sm font-bold text-ink">
            کد پیگیری بانک <span className="text-xs font-normal text-ink-2">(اختیاری)</span>
          </span>
          <Input dir="ltr" maxLength={60} value={bankRef} onChange={(e) => setBankRef(e.target.value)} className="h-11" />
        </label>
      </ConfirmDialog>

      <ConfirmDialog
        open={!!reject}
        onOpenChange={(o) => !o && setReject(undefined)}
        title="رد درخواست برداشت"
        description="مبلغ نگه‌داشته‌شده به کیف پول کاربر برمی‌گردد و دلیل برای او نمایش داده می‌شود."
        confirmLabel="رد درخواست"
        danger
        busy={rejectM.isPending}
        disabled={reason.trim().length < 10}
        error={rejectM.error ? errText(rejectM.error) : undefined}
        onConfirm={() => reject && rejectM.mutate(reject)}
      >
        <label className="block space-y-2">
          <span className="text-sm font-bold text-ink">دلیل رد</span>
          <Textarea aria-label="دلیل رد" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <span className="block text-xs text-ink-2">حداقل ۱۰ کاراکتر · {faNum(reason.trim().length)}</span>
        </label>
      </ConfirmDialog>
    </>
  );
}

/* ---------- wallets ---------- */

function EntryList({ items }: { items: (WalletEntryDto & { user?: UserSummary })[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((e) => (
        <li key={e.id} className="flex items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold text-ink">{faNum(e.description)}</div>
            <div className="mt-0.5 text-xs text-ink-2">
              {e.user ? `${who(e.user)} · ` : ''}
              {WalletEntryKindLabels[e.kind]} · {faDate(e.createdAt)} · {faTime(e.createdAt)}
            </div>
          </div>
          <div className="shrink-0 text-end">
            <div className={cn('text-sm font-extrabold', e.amount >= 0 ? 'text-success' : 'text-ink')}>{signed(e.amount)}</div>
            <div className="text-[11px] text-ink-2">مانده {groupDigits(e.balanceAfter)}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function UserLedgerDialog({ userId, onClose }: { userId?: string; onClose: () => void }) {
  const q = usePagedList(adminCommerceKeys.userLedger(userId ?? ''), (page) => adminFetchUserLedger(userId!, page), !!userId);
  return (
    <Dialog open={!!userId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-lg font-extrabold text-ink">دفتر کیف پول {q.data?.first.user ? who(q.data.first.user) : ''}</DialogTitle>
          <DialogDescription className="text-ink-2">{q.data ? `موجودی فعلی: ${faMoney(q.data.first.balance)}` : 'در حال دریافت…'}</DialogDescription>
        </DialogHeader>
        {q.isLoading ? <Loading /> : q.data?.items.length ? <EntryList items={q.data.items} /> : <p className="text-sm text-ink-2">تراکنشی ثبت نشده است.</p>}
        <LoadMore list={q} />
      </DialogContent>
    </Dialog>
  );
}

function Wallets() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string>();
  const q = useQuery({ queryKey: adminCommerceKeys.wallets(search, page), queryFn: () => adminFetchWallets(search || undefined, page), placeholderData: (p) => p });
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / q.data.limit)) : 1;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard icon={Wallet} label="جمع موجودی کیف پول‌ها" value={q.data ? faMoney(q.data.totalBalance) : '…'} tone="navy" />
        <StatCard icon={BookOpenText} label="تعداد کیف پول‌ها" value={q.data?.total ?? 0} />
      </div>
      <div className="mt-4">
        <AdminSearch label="جستجوی کیف پول" placeholder="نام یا موبایل" value={search} onChange={(v) => (setSearch(v), setPage(1))} />
      </div>
      <AdminCard className="mt-4">
        {q.isLoading ? (
          <Loading />
        ) : !q.data?.items.length ? (
          <EmptyState className="m-4" icon={Wallet} title="کیف پولی پیدا نشد" />
        ) : (
          <ul className="divide-y divide-line">
            {q.data.items.map((w) => (
              <li key={w.userId}>
                <button
                  type="button"
                  onClick={() => setOpen(w.userId)}
                  aria-label={`دفتر ${w.name ?? faNum(w.mobile ?? '')}`}
                  className="flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-surface"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-ink">{w.name ?? '—'}</div>
                    <div className="text-xs text-ink-2" dir="ltr">
                      {faNum(w.mobile ?? '')}
                    </div>
                  </div>
                  <div className="text-end">
                    <div className="text-sm font-extrabold text-ink">{faMoney(w.balance)}</div>
                    <div className="text-[11px] text-ink-2">{faDate(w.updatedAt)}</div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </AdminCard>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            قبلی
          </Button>
          <span className="text-sm text-ink-2">
            {faNum(page)} از {faNum(pages)}
          </span>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            بعدی
          </Button>
        </div>
      )}
      <UserLedgerDialog userId={open} onClose={() => setOpen(undefined)} />
    </>
  );
}

/* ---------- platform ledger ---------- */

function Ledger() {
  const [kind, setKind] = useState('');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: adminCommerceKeys.ledger(kind, page),
    queryFn: () => adminFetchLedger((kind || undefined) as WalletEntryKind | undefined, page),
    placeholderData: (p) => p,
  });
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / q.data.limit)) : 1;
  return (
    <>
      <FilterSelect
        label="نوع تراکنش"
        value={kind}
        onChange={(v) => (setKind(v), setPage(1))}
        options={Object.values(WalletEntryKind).map((k) => ({ v: k, label: WalletEntryKindLabels[k] }))}
      />
      <AdminCard className="mt-4">
        {q.isLoading ? <Loading /> : q.data?.items.length ? <EntryList items={q.data.items} /> : <EmptyState className="m-4" icon={BookOpenText} title="تراکنشی نیست" />}
      </AdminCard>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-center gap-3">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            قبلی
          </Button>
          <span className="text-sm text-ink-2">
            {faNum(page)} از {faNum(pages)}
          </span>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            بعدی
          </Button>
        </div>
      )}
    </>
  );
}

const TABS = ['requests', 'wallets', 'ledger'] as const;

/** /admin/withdrawals — withdrawal queue, all wallets and the platform ledger (spec §6/§7). */
export default function WithdrawalsAdminPage() {
  const [tab, setTab] = useTab(TABS, 'requests');
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">برداشت‌ها و کیف پول‌ها</h1>
        <p className="mt-1 text-sm text-ink-2">بررسی درخواست‌های برداشت، موجودی کاربران و دفتر کل تراکنش‌ها.</p>
      </div>
      <TabBar
        label="بخش‌ها"
        value={tab}
        onChange={setTab}
        tabs={[
          { v: 'requests', label: 'درخواست‌های برداشت' },
          { v: 'wallets', label: 'کیف پول‌ها' },
          { v: 'ledger', label: 'دفتر کل' },
        ]}
      />
      {tab === 'requests' ? <Requests /> : tab === 'wallets' ? <Wallets /> : <Ledger />}
    </div>
  );
}

