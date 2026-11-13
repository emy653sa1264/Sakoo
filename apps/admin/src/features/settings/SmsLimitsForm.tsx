import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Settings } from '@/api/schemas';
import { MSG_CAP, parseCap, parseTime, quietError } from './model';
import { FieldMsg, Section } from './Section';

type Value = Settings['sms.limits'];
interface Draft {
  start: string;
  end: string;
  per: Record<string, { enabled: boolean; cap: string }>;
}

const init = (v: Value): Draft => ({
  start: v.quietHours.start,
  end: v.quietHours.end,
  per: Object.fromEntries(Object.entries(v.perTemplate).map(([c, t]) => [c, { enabled: t.enabled, cap: String(t.dailyCap) }])),
});

const canon = (d: Draft): Draft => ({
  start: parseTime(d.start) ?? d.start,
  end: parseTime(d.end) ?? d.end,
  per: Object.fromEntries(Object.entries(d.per).map(([c, t]) => [c, { enabled: t.enabled, cap: String(parseCap(t.cap) ?? t.cap) }])),
});

export default function SmsLimitsForm({ value }: { value: Value }) {
  const base = init(value);
  const [draft, setDraft] = useState<Draft>(() => init(value));
  const codes = Object.keys(value.perTemplate);
  // A refetch may add a template code the draft has never seen: default it from the stored value.
  const per = (c: string) => draft.per[c] ?? base.per[c];
  const eff: Draft = { ...draft, per: Object.fromEntries(codes.map((c) => [c, per(c)])) };
  const q = quietError(draft.start, draft.end);
  const capErr = (c: string) => (parseCap(per(c).cap) === null ? MSG_CAP : null);
  const valid = !q.start && !q.end && !q.order && codes.every((c) => !capErr(c));
  const dirty = JSON.stringify(canon(eff)) !== JSON.stringify(canon(base));
  const build = (): Value => ({
    quietHours: { start: parseTime(draft.start) ?? draft.start, end: parseTime(draft.end) ?? draft.end },
    perTemplate: Object.fromEntries(codes.map((c) => [c, { enabled: per(c).enabled, dailyCap: parseCap(per(c).cap) ?? 0 }])),
  });
  const setPer = (c: string, patch: Partial<Draft['per'][string]>) =>
    setDraft((d) => ({ ...d, per: { ...d.per, [c]: { ...(d.per[c] ?? base.per[c]), ...patch } } }));

  return (
    <Section settingKey="sms.limits" title="محدودیت پیامک" dirty={dirty} valid={valid} build={build} sig={JSON.stringify(eff)}>
      <fieldset className="flex flex-col gap-2 rounded-md border border-border p-3">
        <legend className="px-1 text-sm font-medium">بازهٔ مجاز ارسال</legend>
        <p className="text-xs text-foreground-secondary">پیامک‌های غیر OTP فقط در این بازه ارسال می‌شوند.</p>
        <div className="flex flex-wrap gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="q-start">شروع بازهٔ مجاز ارسال</Label>
            <Input id="q-start" dir="ltr" inputMode="numeric" placeholder="08:00" value={draft.start} aria-invalid={q.start || q.order ? true : undefined} aria-describedby="q-start-m q-order" onChange={(e) => setDraft({ ...draft, start: e.target.value })} />
            <FieldMsg id="q-start-m" text={q.start} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="q-end">پایان بازهٔ مجاز ارسال</Label>
            <Input id="q-end" dir="ltr" inputMode="numeric" placeholder="22:00" value={draft.end} aria-invalid={q.end || q.order ? true : undefined} aria-describedby="q-end-m q-order" onChange={(e) => setDraft({ ...draft, end: e.target.value })} />
            <FieldMsg id="q-end-m" text={q.end} />
          </div>
        </div>
        <FieldMsg id="q-order" text={q.order} />
      </fieldset>
      <div className="grid gap-3 lg:grid-cols-2">
        {codes.map((c) => (
          <fieldset key={c} className="flex flex-wrap items-start gap-4 rounded-md border border-border p-3">
            <legend className="px-1 text-sm font-medium">
              <bdi dir="ltr">{c}</bdi>
            </legend>
            <label className="mt-6 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={per(c).enabled} onChange={(e) => setPer(c, { enabled: e.target.checked })} />
              <span>{`فعال بودن ${c}`}</span>
            </label>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`cap-${c}`}>{`سقف روزانه ${c}`}</Label>
              <Input id={`cap-${c}`} dir="ltr" inputMode="numeric" className="w-28" value={per(c).cap} aria-invalid={capErr(c) ? true : undefined} aria-describedby={`cap-${c}-m`} onChange={(e) => setPer(c, { cap: e.target.value })} />
              <FieldMsg id={`cap-${c}-m`} text={capErr(c)} />
            </div>
          </fieldset>
        ))}
      </div>
    </Section>
  );
}
