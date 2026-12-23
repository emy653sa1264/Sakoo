import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { fetchSettings, saveSettings, type PlatformSettings } from '@/features/admin/platform-api';
import { faNum, parseFaNumber } from '@/lib/format';

const ROWS = [
  { key: 'club', label: 'عضویت کلوب حرفه‌ای' },
  { key: 'store', label: 'فروشگاه (خرید با لینک مربی)' },
  { key: 'challenge', label: 'چالش‌ها' },
  { key: 'league', label: 'لیگ‌ها' },
  { key: 'platformCompetition', label: 'مسابقات سکو (مربی ورزشکار)' },
  { key: 'competition', label: 'مسابقات باشگاه و مربی (برگزارکننده)' },
  { key: 'parents', label: 'بخش والدین' },
  { key: 'platformCourse', label: 'دوره‌های سکو (مربی مدرس)' },
  { key: 'coachCourse', label: 'دوره‌های اختصاصی مربی' },
  { key: 'tuition', label: 'شهریه' },
] as const;
type Key = (typeof ROWS)[number]['key'] | 'judges';

function Form({ settings }: { settings: PlatformSettings }) {
  const qc = useQueryClient();
  const r = settings.revenue;
  // Club and store shares live with the coach-share rules, which also allow a fixed amount.
  const rules = { club: settings.coachShare.club_fee, store: settings.coachShare.shop_order };
  const isFixed = (k: Key): boolean => (k === 'club' || k === 'store') && rules[k].enabled && rules[k].mode === 'fixed';
  const initial = (k: 'club' | 'store') => (rules[k].enabled && rules[k].mode === 'percent' ? rules[k].value : 0);
  const text = (n: number | null) => (n === null ? '' : faNum(String(n)));
  const [v, setV] = useState<Record<Key, string>>({
    club: text(initial('club')),
    store: text(initial('store')),
    league: text(r.leagueCoachPercent),
    platformCompetition: text(r.platformCompetitionCoachPercent),
    parents: text(r.parentsCoachPercent),
    judges: text(r.clubJudgesPercent),
    competition: text(r.competitionCoachPercent),
    challenge: text(r.challengeCoachPercent),
    platformCourse: text(r.platformCourseCoachPercent),
    coachCourse: text(r.coachCourseCoachPercent),
    tuition: text(r.tuitionCoachPercent),
  });
  const num = (k: Key) => (v[k].trim() ? parseFaNumber(v[k]) : NaN);
  /** The platform's rest, or null when it cannot be worked out from this table. */
  const rest = (k: Key) => {
    if (isFixed(k) || (k === 'club' && num('judges') === 0)) return null;
    const left = 100 - num(k) - (k === 'club' ? num('judges') : 0);
    return Number.isNaN(left) ? null : left;
  };
  const over = ROWS.some((row) => (rest(row.key) ?? 0) < 0);
  const save = useMutation({
    mutationFn: () => {
      const share = (k: 'club' | 'store') => ({ enabled: num(k) > 0, mode: 'percent' as const, value: num(k) > 0 ? num(k) : rules[k].value });
      const changed = (k: 'club' | 'store') => !isFixed(k) && num(k) !== initial(k);
      const coachShare = { ...(changed('club') ? { club_fee: share('club') } : {}), ...(changed('store') ? { shop_order: share('store') } : {}) };
      return saveSettings({
        revenue: {
          competitionCoachPercent: v.competition.trim() ? num('competition') : null,
          platformCompetitionCoachPercent: num('platformCompetition'),
          challengeCoachPercent: num('challenge'),
          leagueCoachPercent: num('league'),
          parentsCoachPercent: num('parents'),
          platformCourseCoachPercent: num('platformCourse'),
          coachCourseCoachPercent: num('coachCourse'),
          tuitionCoachPercent: num('tuition'),
          clubJudgesPercent: num('judges'),
        },
        ...(Object.keys(coachShare).length ? { coachShare } : {}),
      });
    },
    onSuccess: () => { toast.success('قوانین تقسیم درآمد ذخیره شد.'); return qc.invalidateQueries({ queryKey: ['revenue-rules'] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  const field = (k: Key, label: string, optional = false) => (
    <Input aria-label={label} inputMode="numeric" required={!optional} placeholder={optional ? 'پیش‌فرض' : undefined} className="h-10 w-20 text-center" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
  );
  return (
    <form onSubmit={submit} className="space-y-3 rounded-card bg-white p-5 shadow-card" aria-label="تقسیم درآمد">
      <div>
        <h2 className="text-[17px] font-extrabold text-ink">هر پرداخت چطور تقسیم می‌شود؟ (٪)</h2>
        <p className="mt-1 text-[13px] text-ink-2">سهم مربی و داوران را بنویسید؛ سهم سکو خودکار حساب می‌شود.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[14px] text-ink">
          <thead className="text-[13px] text-ink-2">
            <tr><th className="py-2 text-start">مورد</th><th className="px-2 text-start">مربی</th><th className="px-2 text-start">داوران</th><th className="text-start">سکو</th></tr>
          </thead>
          <tbody>
            {ROWS.map(({ key, label }) => {
              const left = rest(key);
              return (
                <tr key={key} className="border-t border-line">
                  <th scope="row" className="py-2 text-start font-bold">{label}</th>
                  <td className="px-2 py-2">{isFixed(key) ? <span className="text-[13px] text-ink-2">مبلغ ثابت (تنظیمات)</span> : field(key, `سهم مربی: ${label}`, key === 'competition')}</td>
                  <td className="px-2">{key === 'club' ? field('judges', 'سهم داوران') : <span className="text-ink-2">—</span>}</td>
                  <td className={left !== null && left < 0 ? 'font-bold text-danger' : 'font-bold'}>{left === null ? '—' : left < 0 ? 'بیش از ۱۰۰٪' : `${faNum(left)}٪`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="list-disc space-y-1 ps-5 text-[13px] text-ink-2">
        <li>سهم داوران بین سه داور تقسیم می‌شود؛ با ۰، هر ارزیابی مبلغ ثابت دارد.</li>
        <li>فروشگاه: سهم مربی فقط وقتی پرداخت می‌شود که خرید با لینک او باشد؛ کالای فروشندگان دیگر هم کارمزد قرارداد خودشان را دارد.</li>
        <li>مسابقات باشگاه و مربی: اگر خالی بماند، کارمزد پیش‌فرض (پایین همین صفحه) اعمال می‌شود.</li>
        <li>سهم‌بران دیگر («سهم‌بری از خرید») از سهم سکو پرداخت می‌شوند.</li>
      </ul>
      <Button type="submit" disabled={save.isPending || over}>ذخیرهٔ سهم‌ها</Button>
    </form>
  );
}

export function RevenueRules() {
  const q = useQuery({ queryKey: ['revenue-rules'], queryFn: fetchSettings });
  return q.data?.revenue && q.data.coachShare ? <Form settings={q.data} /> : null;
}
