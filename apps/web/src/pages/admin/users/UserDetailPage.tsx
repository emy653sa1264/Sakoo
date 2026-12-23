import { isMinor, WalletEntryKindLabels } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Ban, FileBadge, Receipt, RotateCcw, UserX, Wallet } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { JalaliDateInput } from '@/components/common/JalaliDateInput';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ROLE_LABEL, ROW_STATUS_LABEL } from '@/features/admin/labels';
import { fetchUser, platformKeys, setUserBirthDate, setUserSuspended } from '@/features/admin/platform-api';
import { OrderStatusLabels, type OrderStatus } from '@seko/shared';
import { groupDigits } from '@/features/commerce/money';
import { faDate, faMoney, faNum, faRelative, faTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ConfirmDialog, errText } from '../commerce/parts';
import { Initials } from '../components/RegistrationQueue';
import { AccountBadge, roleText } from './parts';

function Card({ title, icon: Icon, children, className }: { title: string; icon: typeof Wallet; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn('min-w-0 rounded-card border border-line/70 bg-white p-5 shadow-card', className)}>
      <h2 className="mb-3 flex items-center gap-2 text-base font-extrabold text-ink">
        <Icon className="size-4.5 text-primary" aria-hidden="true" />
        {title}
      </h2>
      {children}
    </section>
  );
}

function Field({ label, value, ltr }: { label: string; value?: ReactNode; ltr?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-ink-2">{label}</dt>
      <dd className="mt-1 truncate font-bold text-ink" dir={ltr ? 'ltr' : undefined} style={ltr ? { textAlign: 'right' } : undefined}>
        {value ?? '—'}
      </dd>
    </div>
  );
}

/** Decides whether a parent must approve this person's payments; a correction is recorded in the audit log. */
function BirthDate({ id, value = '' }: { id: string; value?: string }) {
  const qc = useQueryClient();
  const [date, setDate] = useState(value);
  const m = useMutation({ mutationFn: () => setUserBirthDate(id, date), onSuccess: () => qc.invalidateQueries({ queryKey: platformKeys.user(id) }) });
  return (
    <div className="mt-4 border-t border-line pt-4">
      <p className="text-[12px] text-ink-2">تاریخ تولد{value && isMinor(value) ? ' (زیر ۱۸ سال)' : ''}</p>
      <div className="mt-1 flex gap-2">
        <JalaliDateInput aria-label="تاریخ تولد" className="min-w-0 flex-1" years={[-100, 0]} value={date} onChange={setDate} />
        <Button variant="outline" disabled={!date || date === value || m.isPending} onClick={() => m.mutate()}>ذخیره</Button>
      </div>
      {m.error && <p role="alert" className="mt-1 text-[13px] text-danger">{errText(m.error)}</p>}
    </div>
  );
}

/** /admin/users/:id — one account: identity, roles, registrations, wallet and recent activity; suspend / reactivate. */
export default function UserDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: platformKeys.user(id), queryFn: () => fetchUser(id) });
  const [confirm, setConfirm] = useState(false);
  const [reason, setReason] = useState('');
  const m = useMutation({
    mutationFn: (suspend: boolean) => setUserSuspended(id, suspend, suspend ? reason.trim() || undefined : undefined),
    onSuccess: () => {
      setConfirm(false);
      setReason('');
      qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });

  const back = (
    <Link to="/admin/users" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-2 hover:text-primary">
      <ArrowRight className="size-4" aria-hidden="true" />
      همهٔ کاربران
    </Link>
  );

  if (q.isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        {back}
        <Skeleton className="h-28 rounded-card" />
        <Skeleton className="h-48 rounded-card" />
      </div>
    );
  }
  if (q.isError || !q.data) {
    return (
      <div className="space-y-4">
        {back}
        <EmptyState icon={UserX} title={q.error?.message ?? 'کاربر یافت نشد'} />
      </div>
    );
  }

  const u = q.data;
  const isAdmin = u.roles.some((r) => r.role === 'super_admin');
  const suspend = !u.suspended;

  return (
    <div className="space-y-5">
      {back}
      <header className="flex flex-col gap-4 rounded-card border border-line/70 bg-white p-5 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <Initials id={u.id} name={u.name ?? 'ک'} className="size-14 text-xl" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-[22px] leading-tight font-extrabold text-ink sm:text-[26px]">{u.name ?? 'بدون نام'}</h1>
              <AccountBadge suspended={u.suspended} />
            </div>
            <p className="mt-1 text-sm text-ink-2">
              عضویت {faDate(u.createdAt)} · {u.lastLoginAt ? `آخرین ورود ${faRelative(u.lastLoginAt)}` : 'هنوز وارد نشده'}
            </p>
            {u.suspended && (
              <p className="mt-1 text-[13px] font-semibold text-danger">
                مسدود از {u.suspendedAt ? faDate(u.suspendedAt) : '—'}
                {u.suspendReason ? ` — ${u.suspendReason}` : ''}
              </p>
            )}
          </div>
        </div>
        {!isAdmin && (
          <Button variant={suspend ? 'outline' : 'default'} className={cn(suspend && 'text-danger')} onClick={() => setConfirm(true)}>
            {suspend ? <Ban aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
            {suspend ? 'مسدود کردن حساب' : 'فعال‌سازی دوباره'}
          </Button>
        )}
      </header>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="مشخصات" icon={FileBadge}>
          <dl className="grid grid-cols-2 gap-4">
            <Field label="موبایل" value={faNum(u.mobile)} ltr />
            <Field label="کد ملی" value={u.nationalId ? faNum(u.nationalId) : undefined} ltr />
            <Field label="نقش فعال" value={u.activeRole ? roleText({ role: u.activeRole, status: 'approved' }) : undefined} />
            <Field label="نقش‌ها" value={u.roles.length ? u.roles.map(roleText).join('، ') : 'بدون نقش'} />
          </dl>
          <BirthDate key={u.birthDate} id={u.id} value={u.birthDate} />
        </Card>

        <Card title="کیف پول" icon={Wallet}>
          <div className="text-[28px] leading-none font-black text-ink">{faMoney(u.walletBalance)}</div>
          <p className="mt-1 text-[12px] text-ink-2">موجودی فعلی</p>
          {u.recentTransactions.length ? (
            <ul className="mt-4 divide-y divide-line">
              {u.recentTransactions.map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold text-ink">{faNum(t.description)}</div>
                    <div className="text-xs text-ink-2">
                      {WalletEntryKindLabels[t.kind]} · {faDate(t.createdAt)} · {faTime(t.createdAt)}
                    </div>
                  </div>
                  <span className={cn('shrink-0 text-sm font-extrabold', t.amount >= 0 ? 'text-success' : 'text-ink')}>
                    {`\u2066${t.amount >= 0 ? '+' : '−'}${groupDigits(Math.abs(t.amount))}\u2069`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-ink-2">تراکنشی ثبت نشده است.</p>
          )}
        </Card>

        <Card title="درخواست‌های ثبت‌نام" icon={FileBadge}>
          {u.registrations.length ? (
            <ul className="divide-y divide-line">
              {u.registrations.map((r) => (
                <li key={r.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <Link to={`/admin/registrations?status=${r.status}&id=${r.id}`} className="text-sm font-bold text-ink hover:text-primary">
                      {ROLE_LABEL[r.role]}
                    </Link>
                    <div className="text-xs text-ink-2">
                      کد پیگیری {faNum(r.trackingCode)} · {faDate(r.submittedAt)}
                    </div>
                  </div>
                  <StatusBadge status={r.status} label={ROW_STATUS_LABEL[r.status]} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-2">درخواستی ثبت نکرده است.</p>
          )}
        </Card>

        <Card title="سفارش‌های اخیر" icon={Receipt}>
          {u.recentOrders.length ? (
            <ul className="divide-y divide-line">
              {u.recentOrders.map((o) => (
                <li key={o.id} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-ink">سفارش {faNum(o.number)}</div>
                    <div className="text-xs text-ink-2">
                      {OrderStatusLabels[o.status as OrderStatus] ?? o.status} · {faDate(o.createdAt)}
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-extrabold text-ink">{faMoney(o.total)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-2">سفارشی ثبت نکرده است.</p>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={confirm}
        onOpenChange={(o) => !o && setConfirm(false)}
        title={suspend ? 'مسدود کردن حساب' : 'فعال‌سازی دوباره'}
        description={
          suspend
            ? `${u.name ?? faNum(u.mobile)} دیگر نمی‌تواند وارد شود و همهٔ نشست‌های فعلی‌اش بسته می‌شود.`
            : `${u.name ?? faNum(u.mobile)} دوباره می‌تواند وارد سکو شود.`
        }
        confirmLabel={suspend ? 'مسدود شود' : 'فعال شود'}
        danger={suspend}
        busy={m.isPending}
        error={m.error ? errText(m.error) : undefined}
        onConfirm={() => m.mutate(suspend)}
      >
        {suspend && (
          <label className="block space-y-2">
            <span className="text-sm font-bold text-ink">دلیل (اختیاری)</span>
            <Textarea aria-label="دلیل (اختیاری)" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
        )}
      </ConfirmDialog>
    </div>
  );
}
