import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { FormAlert } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { createJudge, fetchJudgeSettings, fetchJudges, judgeKeys, saveJudgeSettings, updateJudge } from '@/features/clubs/api';
import type { Judge } from '@/features/clubs/types';
import { faMoney, faNum, parseFaNumber } from '@/lib/format';
import { ClubsAdminTabs } from './ClubsAdminTabs';

const input = 'h-11 w-full rounded-control border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/20';

/** Empty → undefined (not set); otherwise a non-negative whole Toman amount or NaN. */
const toFee = (s: string) => (s.trim() === '' ? undefined : parseFaNumber(s));

function DefaultFee() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: judgeKeys.settings, queryFn: fetchJudgeSettings });
  const [value, setValue] = useState<string>();
  const [error, setError] = useState<string>();
  const save = useMutation({
    mutationFn: (fee: number) => saveJudgeSettings(fee),
    onSuccess: () => {
      toast.success('حق‌الزحمهٔ پیش‌فرض ذخیره شد.');
      setValue(undefined);
      void qc.invalidateQueries({ queryKey: judgeKeys.settings });
      void qc.invalidateQueries({ queryKey: judgeKeys.list });
    },
  });
  const shown = value ?? (q.data ? String(q.data.defaultFee) : '');
  return (
    <section className="rounded-card border border-line/70 bg-white p-5 shadow-card" aria-labelledby="fee-h">
      <h2 id="fee-h" className="text-base font-extrabold text-ink">
        حق‌الزحمهٔ پیش‌فرض هر ارزیابی
      </h2>
      <p className="mt-1 text-[13px] text-ink-2">داوران درصدی از هر عضویت می‌گیرند («کارمزد و درآمد»). این مبلغ (یا مبلغ اختصاصی همان داور) فقط وقتی آن درصد ۰ باشد پرداخت می‌شود.</p>
      <form
        className="mt-3 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const n = parseFaNumber(shown);
          if (!Number.isInteger(n)) return setError('مبلغ باید عدد صحیح (تومان) باشد.');
          setError(undefined);
          save.mutate(n);
        }}
      >
        <div className="min-w-[200px] flex-1">
          <label htmlFor="default-fee" className="mb-1 block text-sm font-bold text-ink">
            مبلغ پیش‌فرض (تومان)
          </label>
          <input id="default-fee" inputMode="numeric" className={input} value={shown} onChange={(e) => setValue(e.target.value)} />
        </div>
        <Button type="submit" disabled={save.isPending}>
          ذخیرهٔ مبلغ پیش‌فرض
        </Button>
      </form>
      {(error || save.error) && <FormAlert className="mt-3">{error ?? save.error?.message}</FormAlert>}
    </section>
  );
}

function JudgeRow({ j }: { j: Judge }) {
  const qc = useQueryClient();
  const [fee, setFee] = useState(j.fee === undefined ? '' : String(j.fee));
  const [mobile, setMobile] = useState(j.mobile ?? '');
  const [error, setError] = useState<string>();
  const save = useMutation({
    mutationFn: (body: Parameters<typeof updateJudge>[1]) => updateJudge(j.id, body),
    onSuccess: () => {
      toast.success(`«${j.name}» ذخیره شد.`);
      void qc.invalidateQueries({ queryKey: judgeKeys.list });
    },
  });
  return (
    <li className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-ink">{j.name}</span>
        <span className="text-[13px] text-ink-2">{`حق‌الزحمهٔ مؤثر: ${faMoney(j.effectiveFee)}`}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`fee-${j.id}`} className="mb-1 block text-[13px] font-bold text-ink">{`مبلغ اختصاصی ${j.name} (تومان)`}</label>
          <input id={`fee-${j.id}`} inputMode="numeric" className={input} placeholder="پیش‌فرض" value={fee} onChange={(e) => setFee(e.target.value)} />
        </div>
        <div>
          <label htmlFor={`mobile-${j.id}`} className="mb-1 block text-[13px] font-bold text-ink">{`موبایل حساب ${j.name} (اختیاری)`}</label>
          <input id={`mobile-${j.id}`} dir="ltr" inputMode="numeric" className={input} value={mobile} onChange={(e) => setMobile(e.target.value)} />
        </div>
      </div>
      {(error || save.error) && <FormAlert>{error ?? save.error?.message}</FormAlert>}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={save.isPending}
          onClick={() => {
            const f = toFee(fee);
            if (f !== undefined && !Number.isInteger(f)) return setError('مبلغ باید عدد صحیح (تومان) باشد.');
            setError(undefined);
            save.mutate({ fee: f ?? null, mobile: mobile.trim() === '' ? null : mobile.trim() });
          }}
        >
          {`ذخیرهٔ ${j.name}`}
        </Button>
        <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate({ active: !j.active })}>
          {j.active ? `غیرفعال کردن ${j.name}` : `فعال کردن ${j.name}`}
        </Button>
        {!j.active && <span className="self-center text-[13px] text-danger">غیرفعال</span>}
      </div>
    </li>
  );
}

function AddJudge() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [fee, setFee] = useState('');
  const [error, setError] = useState<string>();
  const add = useMutation({
    mutationFn: (b: Parameters<typeof createJudge>[0]) => createJudge(b),
    onSuccess: (j) => {
      toast.success(`داور «${j.name}» اضافه شد.`);
      setName('');
      setMobile('');
      setFee('');
      void qc.invalidateQueries({ queryKey: judgeKeys.list });
    },
  });
  return (
    <section className="rounded-card border border-line/70 bg-white p-5 shadow-card" aria-labelledby="add-h">
      <h2 id="add-h" className="text-base font-extrabold text-ink">
        افزودن داور
      </h2>
      <form
        className="mt-3 grid gap-3 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          const f = toFee(fee);
          if (name.trim().length < 2) return setError('نام داور را بنویسید.');
          if (f !== undefined && !Number.isInteger(f)) return setError('مبلغ باید عدد صحیح (تومان) باشد.');
          setError(undefined);
          add.mutate({ name: name.trim(), ...(mobile.trim() ? { mobile: mobile.trim() } : {}), ...(f !== undefined ? { fee: f } : {}) });
        }}
      >
        <div>
          <label htmlFor="judge-name" className="mb-1 block text-sm font-bold text-ink">
            نام داور
          </label>
          <input id="judge-name" className={input} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label htmlFor="judge-mobile" className="mb-1 block text-sm font-bold text-ink">
            موبایل حساب کاربری (اختیاری)
          </label>
          <input id="judge-mobile" dir="ltr" inputMode="numeric" className={input} value={mobile} onChange={(e) => setMobile(e.target.value)} />
        </div>
        <div>
          <label htmlFor="judge-fee" className="mb-1 block text-sm font-bold text-ink">
            حق‌الزحمهٔ اختصاصی (اختیاری)
          </label>
          <input id="judge-fee" inputMode="numeric" className={input} value={fee} onChange={(e) => setFee(e.target.value)} />
        </div>
        <div className="sm:col-span-3">
          {(error || add.error) && <FormAlert className="mb-3">{error ?? add.error?.message}</FormAlert>}
          <Button type="submit" disabled={add.isPending}>
            {add.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
            افزودن داور
          </Button>
        </div>
      </form>
    </section>
  );
}

/** `/admin/clubs/judges` — the judges list, each judge's fee and linked account, and the default fee. */
export default function JudgesAdminPage() {
  const q = useQuery({ queryKey: judgeKeys.list, queryFn: fetchJudges });
  return (
    <div className="space-y-5 lg:space-y-6">
      <header>
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">داوران</h1>
        <p className="mt-1 text-sm text-ink-2">{`برای هر ویدیو سه داور از این فهرست انتخاب می‌شود${q.data ? ` · ${faNum(q.data.length)} داور` : ''}.`}</p>
      </header>
      <ClubsAdminTabs />
      <DefaultFee />
      <AddJudge />
      <section className="rounded-card border border-line/70 bg-white shadow-card">
        {q.isLoading ? (
          <Skeleton className="m-4 h-24 rounded-card" />
        ) : q.error ? (
          <p role="alert" className="p-5 text-sm text-danger">
            {q.error.message}
          </p>
        ) : !q.data?.length ? (
          <p className="p-5 text-sm text-ink-2">هنوز داوری اضافه نشده است.</p>
        ) : (
          <ul className="divide-y divide-line">
            {q.data.map((j) => (
              <JudgeRow key={`${j.id}-${j.fee}-${j.mobile}`} j={j} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
