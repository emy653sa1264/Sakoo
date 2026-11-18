import { OfferInput, offerFinalPrice } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Check, Clock3, Pause, Percent } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Field, FormAlert } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { JalaliDayPicker } from '@/components/common/JalaliDayPicker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Pill } from '@/features/commerce/ui';
import { tehranToday } from '@/features/coach/labels';
import { activateOffer, createOffer, fetchMyOffers, OFFER_STATUS_LABEL, OFFER_STATUS_TONE, offerKeys, pauseOffer } from '@/features/offers/api';
import { fetchMySpaces, spaceKeys } from '@/features/spaces/api';
import { faDate, faInt, faNum, faRelative, parseFaNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

const selectClass = 'h-12 w-full rounded-control border border-line bg-white px-3.5 text-[14px] text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/20';
const EXPIRY_HOURS = [1, 2, 6, 12, 24, 48];
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const weekday = (iso: string) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 1) % 7;
const STATUS_ICON = { active: Check, paused: Pause, expired: Clock3, booked: CalendarCheck } as const;

/** Owner «پیشنهادهای تخفیفی» (design 03, lower card): builder with live preview + offers table with pause/activate. */
export default function OffersPage() {
  const qc = useQueryClient();
  const today = tehranToday();
  const spaces = useQuery({ queryKey: spaceKeys.mine, queryFn: fetchMySpaces });
  const offers = useQuery({ queryKey: offerKeys.mine, queryFn: fetchMyOffers });
  const published = useMemo(() => (spaces.data ?? []).filter((s) => s.status === 'published'), [spaces.data]);

  const [spaceId, setSpaceId] = useState('');
  const [date, setDate] = useState(today);
  const [startPick, setStartPick] = useState('');
  const [units, setUnits] = useState(1);
  const [percentText, setPercentText] = useState('');
  const [hours, setHours] = useState(1);
  const [error, setError] = useState<string>();
  const [fieldError, setFieldError] = useState<string>();

  const space = published.find((s) => s.id === spaceId) ?? published[0];
  const session = space?.pricingType === 'session';
  const effUnits = session ? 1 : units;
  const startOptions = useMemo(() => {
    if (!space) return [];
    const out: string[] = [];
    for (const w of space.schedule.filter((x) => x.day === weekday(date))) {
      if (session) out.push(w.start);
      else for (let m = mins(w.start); m + effUnits * 60 <= mins(w.end); m += 60) out.push(hhmm(m));
    }
    return out.sort();
  }, [space, date, session, effUnits]);
  const start = startOptions.includes(startPick) ? startPick : (startOptions[0] ?? '');

  const percent = parseFaNumber(percentText);
  const validPercent = Number.isInteger(percent) && percent >= 1 && percent <= 90;
  const original = space ? space.basePrice * effUnits : 0;
  const final = validPercent ? offerFinalPrice(original, percent) : 0;

  const refresh = () => qc.invalidateQueries({ queryKey: offerKeys.mine });
  const create = useMutation({
    mutationFn: createOffer,
    onSuccess: () => {
      setError(undefined);
      setPercentText('');
      toast.success('پیشنهاد منتشر شد.');
      return refresh();
    },
    onError: (e) => setError((e as Error).message),
  });
  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => (active ? activateOffer(id) : pauseOffer(id)),
    onSuccess: refresh,
    onError: (e) => toast.error((e as Error).message),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    setFieldError(undefined);
    if (!space) return;
    const parsed = OfferInput.safeParse({
      spaceId: space.id,
      date,
      start,
      units: effUnits,
      discountPercent: Number.isNaN(percent) ? undefined : percent,
      expiresAt: new Date(Date.now() + hours * 3600_000).toISOString(),
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      if (issue?.path[0] === 'discountPercent') setFieldError(Number.isNaN(percent) ? 'درصد تخفیف را وارد کنید.' : issue.message);
      else setError(issue?.message);
      return;
    }
    create.mutate(parsed.data);
  };

  return (
    <div className="space-y-5">
      <h1 className="text-[26px] font-extrabold text-ink">پیشنهادهای تخفیفی</h1>

      <section className="rounded-card border border-line bg-white p-5" aria-label="پیشنهاد تخفیفی برای ساعت خالی">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold text-ink">پیشنهاد تخفیفی برای ساعت خالی</h2>
          <span className="rounded-pill bg-warning-50 px-3 py-1 text-[12px] font-bold text-warning">محاسبه خودکار</span>
        </div>
        {spaces.isLoading ? (
          <Skeleton className="mt-4 h-40 rounded-card" />
        ) : published.length === 0 ? (
          <p className="mt-4 text-sm text-ink-2">برای ساخت پیشنهاد، ابتدا باید یک فضای منتشرشده داشته باشید.</p>
        ) : (
          <form onSubmit={submit} noValidate className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="فضا">
                {(p) => (
                  <select {...p} className={selectClass} value={space?.id} onChange={(e) => setSpaceId(e.target.value)}>
                    {published.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="ساعت شروع" error={startOptions.length === 0 ? 'این روز در برنامهٔ فضا نیست.' : undefined}>
                {(p) => (
                  <select {...p} className={selectClass} value={start} onChange={(e) => setStartPick(e.target.value)} disabled={startOptions.length === 0}>
                    {startOptions.map((t) => (
                      <option key={t} value={t}>{faNum(t)}</option>
                    ))}
                  </select>
                )}
              </Field>
              {!session && (
                <Field label="مدت (ساعت)">
                  {(p) => (
                    <select {...p} className={selectClass} value={units} onChange={(e) => setUnits(Number(e.target.value))}>
                      {[1, 2, 3, 4].map((n) => (
                        <option key={n} value={n}>{faNum(n)}</option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              <Field label="قیمت اصلی">{(p) => <Input {...p} readOnly value={faInt(original)} />}</Field>
              <Field label="درصد تخفیف" required error={fieldError}>
                {(p) => <Input {...p} inputMode="numeric" value={percentText} placeholder="۳۰" onChange={(e) => setPercentText(e.target.value)} />}
              </Field>
              <Field label="انقضای پیشنهاد">
                {(p) => (
                  <select {...p} className={selectClass} value={hours} onChange={(e) => setHours(Number(e.target.value))}>
                    {EXPIRY_HOURS.map((h) => (
                      <option key={h} value={h}>{faNum(h)} ساعت دیگر</option>
                    ))}
                  </select>
                )}
              </Field>
            </div>
            <div>
              <p className="mb-2 text-sm font-bold text-ink">تاریخ</p>
              <JalaliDayPicker value={date} onChange={setDate} today={today} />
            </div>
            {error && <FormAlert>{error}</FormAlert>}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-primary-50 p-4">
              <Button type="submit" disabled={create.isPending || !start}>انتشار پیشنهاد</Button>
              <p className="flex items-center gap-2 text-sm text-ink">
                <Percent className="size-4 text-primary" aria-hidden="true" />
                <span className="text-ink-2">پیش‌نمایش:</span>
                {validPercent ? (
                  <span className="font-extrabold text-primary" aria-live="polite">{`${faInt(original)} ← ${faInt(final)} (تخفیف ${faInt(original - final)})`}</span>
                ) : (
                  <span className="text-ink-2">درصد تخفیف را بین ۱ تا ۹۰ وارد کنید.</span>
                )}
              </p>
            </div>
          </form>
        )}
      </section>

      {offers.isLoading ? (
        <Skeleton className="h-40 rounded-card" />
      ) : offers.isError ? (
        <p className="text-sm text-danger">{(offers.error as Error).message}</p>
      ) : offers.data && offers.data.length === 0 ? (
        <EmptyState className="bg-white" icon={Percent} title="هنوز پیشنهادی نساخته‌اید" description="ساعت‌های خالی را با تخفیف منتشر کنید تا در بخش پیشنهادهای ویژه دیده شوند." />
      ) : (
        <div className="overflow-x-auto rounded-card border border-line bg-white">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-start text-[13px] text-ink-2">
                {['فضا', 'زمان', 'قیمت', 'انقضا', 'وضعیت', ''].map((h, i) => (
                  <th key={i} scope="col" className="px-4 py-3 text-start font-bold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {offers.data?.map((o) => {
                const Icon = STATUS_ICON[o.status];
                return (
                  <tr key={o.id}>
                    <th scope="row" className="px-4 py-3 text-start font-extrabold text-ink">{o.spaceName}</th>
                    <td className="px-4 py-3 text-ink">{faDate(o.date)} · {faNum(o.start)} – {faNum(o.end)}</td>
                    <td className="px-4 py-3">
                      <s className="me-2 text-[12px] text-ink-2">{faInt(o.originalPrice)}</s>
                      <span className="font-bold text-ink">{faInt(o.finalPrice)}</span>
                    </td>
                    <td className="px-4 py-3 text-ink-2">{o.status === 'active' || o.status === 'paused' ? faRelative(o.expiresAt) : '—'}</td>
                    <td className="px-4 py-3">
                      <Pill icon={Icon} tone={OFFER_STATUS_TONE[o.status]}>{OFFER_STATUS_LABEL[o.status]}</Pill>
                    </td>
                    <td className={cn('px-4 py-3 text-end')}>
                      {o.status === 'active' && (
                        <Button variant="outline" size="sm" disabled={toggle.isPending} onClick={() => toggle.mutate({ id: o.id, active: false })}>مکث</Button>
                      )}
                      {o.status === 'paused' && (
                        <Button variant="outline" size="sm" disabled={toggle.isPending} onClick={() => toggle.mutate({ id: o.id, active: true })}>فعال‌سازی</Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
