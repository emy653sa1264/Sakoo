import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Settings } from '@/api/schemas';
import { DOC_TYPE_LABELS } from '@/features/users/model';
import { ALLOWED_MIME, FORMATS, MSG_STORED_SIZE, bytesToMb, formatError, mbToBytes, parseMb, sizeError } from './model';
import { FieldMsg, Section } from './Section';

type Value = Settings['documents.limits'];
type Row = { mb: string; mime: string[] };
type Draft = Record<string, Row>;

const init = (v: Value): Draft =>
  Object.fromEntries(Object.entries(v).map(([t, l]) => [t, { mb: bytesToMb(l.maxBytes), mime: [...l.mime] }]));
const canon = (d: Draft): Draft =>
  Object.fromEntries(Object.entries(d).map(([t, r]) => [t, { mb: String(parseMb(r.mb) ?? r.mb), mime: r.mime }]));

export default function DocumentLimitsForm({ value }: { value: Value }) {
  const base = init(value);
  const [draft, setDraft] = useState<Draft>(() => init(value));
  const types = Object.keys(value);
  // A refetch may add a type the draft has never seen: default it from the stored value.
  const row = (t: string): Row => draft[t] ?? base[t];
  const eff: Draft = Object.fromEntries(types.map((t) => [t, row(t)]));
  const set = (t: string, patch: Partial<Row>) => setDraft((d) => ({ ...d, [t]: { ...(d[t] ?? base[t]), ...patch } }));

  const sizeMsg = (t: string) => {
    const e = sizeError(row(t).mb);
    return e && value[t].maxBytes <= 0 && row(t).mb === base[t].mb ? MSG_STORED_SIZE : e;
  };
  const errors = Object.fromEntries(types.map((t) => [t, { size: sizeMsg(t), format: formatError(row(t).mime) }]));
  const valid = types.every((t) => !errors[t].size && !errors[t].format);
  const dirty = JSON.stringify(canon(eff)) !== JSON.stringify(canon(base));
  // Untouched sizes keep the exact stored bytes (the MB field only shows one decimal).
  const build = (): Value =>
    Object.fromEntries(
      types.map((t) => [
        t,
        { maxBytes: row(t).mb === base[t].mb ? value[t].maxBytes : mbToBytes(parseMb(row(t).mb) ?? 0), mime: row(t).mime },
      ]),
    );

  return (
    <Section settingKey="documents.limits" title="محدودیت مدارک" dirty={dirty} valid={valid} build={build} sig={JSON.stringify(eff)}>
      <div className="grid gap-4 lg:grid-cols-2">
        {types.map((t) => {
          const label = DOC_TYPE_LABELS[t] ?? t;
          const r = row(t);
          // known formats plus any stored unknown mime, so an unknown one can be un-ticked (removed)
          const mimes = [...ALLOWED_MIME, ...r.mime.filter((m) => !ALLOWED_MIME.includes(m))];
          return (
            <fieldset key={t} className="flex flex-col gap-2 rounded-md border border-border p-3">
              <legend className="px-1 text-sm font-medium">{label}</legend>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`dl-${t}`}>{`حداکثر حجم ${label} (مگابایت)`}</Label>
                <Input
                  id={`dl-${t}`}
                  dir="ltr"
                  inputMode="decimal"
                  value={r.mb}
                  aria-invalid={errors[t].size ? true : undefined}
                  aria-describedby={`dl-${t}-m`}
                  onChange={(e) => set(t, { mb: e.target.value })}
                />
                <FieldMsg id={`dl-${t}-m`} text={errors[t].size} />
              </div>
              <div role="group" aria-label={`قالب‌های مجاز ${label}`} aria-describedby={`dl-${t}-f`} className="flex flex-wrap gap-4">
                {mimes.map((m) => {
                  const known = FORMATS.find((f) => f.mime === m);
                  return (
                    <label key={m} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        aria-label={`${known?.label ?? m} برای ${label}`}
                        checked={r.mime.includes(m)}
                        onChange={(e) => set(t, { mime: e.target.checked ? [...r.mime, m] : r.mime.filter((x) => x !== m) })}
                      />
                      <span>{known?.label ?? m}</span>
                    </label>
                  );
                })}
              </div>
              <FieldMsg id={`dl-${t}-f`} text={errors[t].format} />
            </fieldset>
          );
        })}
      </div>
    </Section>
  );
}
