import type { CoachShareRule, CommissionBasis, CommissionOverrideScope } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  BASIS_LABEL, clearCommissionOverride, earningKeys, fetchCommission, fetchCommissionHistory, fetchEarningsOverview, setCommission, setCommissionOverride,
} from '@/features/earnings/api';
import { faDate, faMoney, faNum, parseFaNumber } from '@/lib/format';
import { RevenueReport } from './RevenueReport';
import { RevenueRules } from './RevenueRules';

const selectClass = 'h-12 w-full rounded-control border border-line bg-white px-3.5 text-[14px] text-ink outline-none focus:border-primary';
const SCOPE_LABEL: Record<CommissionOverrideScope, string> = { space: 'فضا', owner: 'باشگاه / مربی' };

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-card bg-white p-4 shadow-card">
      <p className="text-[13px] text-ink-2">{label}</p>
      <p className={`mt-1 text-[22px] font-extrabold text-ink ${tone ?? ''}`}>{value}</p>
    </div>
  );
}

const RULE_LABEL: Record<string, string> = {
  'spaces.commissionPercent': 'کارمزد پلتفرم',
  'spaces.commissionBasis': 'مبنای کارمزد',
  'coachShare.club_fee': 'سهم مربی از کلوب',
  'coachShare.shop_order': 'سهم مربی از فروشگاه',
  'revenue.competitionCoachPercent': 'سهم برگزارکنندهٔ مسابقه',
  'revenue.platformCompetitionCoachPercent': 'سهم مربی از مسابقات سکو',
  'revenue.challengeCoachPercent': 'سهم مربی از چالش',
  'revenue.leagueCoachPercent': 'سهم مربی از لیگ',
  'revenue.parentsCoachPercent': 'سهم مربی از بخش والدین',
  'revenue.platformCourseCoachPercent': 'سهم مربی از دورهٔ سکو',
  'revenue.coachCourseCoachPercent': 'سهم مربی از دورهٔ خودش',
  'revenue.tuitionCoachPercent': 'سهم مربی از شهریه',
  'revenue.clubJudgesPercent': 'سهم داوران از کلوب',
};
const fmt = (v: unknown): string => {
  if (typeof v === 'number') return faNum(v);
  if (v && typeof v === 'object' && 'enabled' in v) {
    const r = v as CoachShareRule;
    return !r.enabled ? 'خاموش' : r.mode === 'percent' ? `${faNum(r.value)}٪` : faMoney(r.value);
  }
  return typeof v === 'string' ? (BASIS_LABEL[v as CommissionBasis] ?? v) : '—';
};
const describe = (c: { action: string; changes: Record<string, { before: unknown; after: unknown }> }) =>
  Object.entries(c.changes)
    // One settings save may hold unrelated changes too.
    .filter(([k]) => c.action !== 'settings.update' || RULE_LABEL[k])
    .map(([k, v]) => `${RULE_LABEL[k] ?? (c.action.includes('clear') ? 'حذف استثنا' : 'استثنای کارمزد')}: ${fmt(v.before)} ← ${fmt(v.after)}`)
    .join('، ');

/** Admin «کارمزد و درآمد» — design 05: platform percent and basis, overrides, history and earnings totals. */
export default function AdminCommissionPage() {
  const qc = useQueryClient();
  const [percentText, setPercentText] = useState<string>();
  const [scope, setScope] = useState<CommissionOverrideScope>('space');
  const [targetId, setTargetId] = useState('');
  const [overrideText, setOverrideText] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const range = { ...(from ? { from } : {}), ...(to ? { to } : {}) };

  const settings = useQuery({ queryKey: earningKeys.commission, queryFn: fetchCommission });
  const history = useQuery({ queryKey: earningKeys.history, queryFn: fetchCommissionHistory });
  const overview = useQuery({ queryKey: earningKeys.overview(range), queryFn: () => fetchEarningsOverview(range) });
  const refresh = () => qc.invalidateQueries({ queryKey: earningKeys.all });
  const onError = (e: unknown) => toast.error((e as Error).message);

  const savePlatform = useMutation({
    mutationFn: (v: { percent?: number; basis?: CommissionBasis }) => setCommission(v),
    onSuccess: () => { toast.success('کارمزد ذخیره شد. فقط روی رزروهای بعدی اثر دارد.'); setPercentText(undefined); return refresh(); },
    onError,
  });
  const addOverride = useMutation({
    mutationFn: () => setCommissionOverride(scope, targetId.trim(), parseFaNumber(overrideText)),
    onSuccess: () => { toast.success('استثنا ذخیره شد.'); setTargetId(''); setOverrideText(''); return refresh(); },
    onError,
  });
  const removeOverride = useMutation({
    mutationFn: (v: { scope: CommissionOverrideScope; id: string }) => clearCommissionOverride(v.scope, v.id),
    onSuccess: () => { toast.success('استثنا حذف شد.'); return refresh(); },
    onError,
  });

  const s = settings.data;
  const percentValue = percentText ?? (s ? String(s.percent) : '');
  const parsed = parseFaNumber(percentValue);
  const validPercent = Number.isInteger(parsed) && parsed >= 0 && parsed <= 50;
  const parsedOverride = parseFaNumber(overrideText);
  const validOverride = targetId.trim().length > 0 && Number.isInteger(parsedOverride) && parsedOverride >= 0 && parsedOverride <= 100;
  const o = overview.data;
  const dateInput = 'h-11 rounded-control border border-line bg-white px-3 text-sm text-ink';

  return (
    <div className="space-y-6">
      <h1 className="text-[26px] font-extrabold text-ink">کارمزد و درآمد</h1>
      <RevenueRules />
      <RevenueReport />
      {settings.isLoading ? (
        <Skeleton className="h-48 rounded-card" />
      ) : settings.isError ? (
        <p className="text-sm text-danger">{(settings.error as Error).message}</p>
      ) : s ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="space-y-3 rounded-card bg-white p-5 shadow-card" aria-label="کارمزد پلتفرم">
            <h2 className="text-[17px] font-extrabold text-ink">کارمزد پلتفرم</h2>
            <label className="block text-sm font-bold text-ink" htmlFor="commission-percent">کارمزد پیش‌فرض (٪)</label>
            <Input id="commission-percent" inputMode="numeric" value={percentValue} onChange={(e) => setPercentText(e.target.value)} />
            <label className="block text-sm font-bold text-ink" htmlFor="commission-basis">مبنای محاسبه</label>
            <select id="commission-basis" className={selectClass} value={s.basis} disabled={savePlatform.isPending} onChange={(e) => savePlatform.mutate({ basis: e.target.value as CommissionBasis })}>
              {(Object.keys(BASIS_LABEL) as CommissionBasis[]).map((b) => <option key={b} value={b}>{BASIS_LABEL[b]}</option>)}
            </select>
            <p className="text-[13px] text-ink-2">اولویت: کارمزد فضا ← کارمزد باشگاه / مربی ← پیش‌فرض. تغییر کارمزد فقط روی رزروهای بعدی اثر دارد؛ رزروهای پرداخت‌شده بدون تغییر می‌مانند.</p>
            {percentText !== undefined && !validPercent && <p className="text-sm text-danger">کارمزد باید عددی صحیح بین ۰ تا ۵۰ باشد.</p>}
            <Button disabled={!validPercent || percentText === undefined || savePlatform.isPending} onClick={() => savePlatform.mutate({ percent: parsed })}>ذخیره کارمزد</Button>
          </section>

          <section className="space-y-3 rounded-card bg-white p-5 shadow-card" aria-label="استثناها">
            <h2 className="text-[17px] font-extrabold text-ink">استثناهای کارمزد</h2>
            {s.overrides.length === 0 ? (
              <p className="text-sm text-ink-2">استثنایی ثبت نشده است.</p>
            ) : (
              <ul className="divide-y divide-line">
                {s.overrides.map((r) => (
                  <li key={`${r.scope}:${r.targetId}`} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-ink">{r.targetName}</p>
                      <p className="text-[12px] text-ink-2">{SCOPE_LABEL[r.scope]}</p>
                    </div>
                    <span className="font-extrabold text-ink">{faNum(r.percent)}٪</span>
                    <Button size="sm" variant="outline" className="text-danger" disabled={removeOverride.isPending} onClick={() => removeOverride.mutate({ scope: r.scope, id: r.targetId })}>حذف</Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="grid gap-2 border-t border-line pt-3 sm:grid-cols-[8rem_1fr_6rem]">
              <select aria-label="نوع استثنا" className={selectClass} value={scope} onChange={(e) => setScope(e.target.value as CommissionOverrideScope)}>
                <option value="space">فضا</option>
                <option value="owner">باشگاه / مربی</option>
              </select>
              <Input aria-label="شناسه" dir="ltr" placeholder="شناسه فضا یا کاربر مالک" value={targetId} onChange={(e) => setTargetId(e.target.value)} />
              <Input aria-label="درصد استثنا" inputMode="numeric" placeholder="٪" value={overrideText} onChange={(e) => setOverrideText(e.target.value)} />
            </div>
            <Button variant="outline" disabled={!validOverride || addOverride.isPending} onClick={() => addOverride.mutate()}>افزودن استثنا</Button>
          </section>
        </div>
      ) : null}

      <section className="space-y-3" aria-label="گزارش درآمد">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-[20px] font-extrabold text-ink">گزارش درآمد رزروها</h2>
          <div className="flex gap-3">
            <input aria-label="از تاریخ" type="date" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} className={dateInput} />
            <input aria-label="تا تاریخ" type="date" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} className={dateInput} />
          </div>
        </div>
        {overview.isLoading ? (
          <Skeleton className="h-32 rounded-card" />
        ) : o ? (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="ارزش رزروها" value={faMoney(o.gross)} />
              <Stat label="درآمد کارمزد سکو" value={faMoney(o.commission)} tone="text-primary" />
              <Stat label="سهم ارائه‌دهندگان (واریزشده)" value={faMoney(o.ownerPayouts)} tone="text-success" />
              <Stat label="در انتظار واریز" value={faMoney(o.ownerPending)} />
            </div>
            {o.byOwner.length > 0 && (
              <div className="overflow-x-auto rounded-card bg-white p-4 shadow-card">
                <table className="w-full text-start text-[14px]">
                  <thead className="text-[13px] text-ink-2">
                    <tr><th className="py-2 text-start">ارائه‌دهنده</th><th className="text-start">رزرو</th><th className="text-start">ناخالص</th><th className="text-start">کارمزد</th><th className="text-start">سهم ارائه‌دهنده</th></tr>
                  </thead>
                  <tbody>
                    {o.byOwner.map((r) => (
                      <tr key={r.ownerId} className="border-t border-line">
                        <td className="py-2 font-bold text-ink">{r.ownerName}</td>
                        <td>{faNum(r.bookings)}</td>
                        <td>{faMoney(r.gross)}</td>
                        <td>{faMoney(r.commission)}</td>
                        <td>{faMoney(r.ownerAmount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : null}
      </section>

      <section className="space-y-2 rounded-card bg-white p-5 shadow-card" aria-label="تاریخچه تغییرات">
        <h2 className="text-[17px] font-extrabold text-ink">تاریخچهٔ تغییرات</h2>
        {history.data && history.data.length > 0 ? (
          <ul className="divide-y divide-line text-[14px]">
            {history.data.map((h) => (
              <li key={h.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="text-ink">{describe(h)}</span>
                <span className="text-[13px] text-ink-2">{faDate(h.createdAt)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-2">تغییری ثبت نشده است.</p>
        )}
      </section>
    </div>
  );
}
