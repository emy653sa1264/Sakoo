import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { Settings } from '@/api/schemas';
import { CONTACT_FIELDS, MSG_BUILD, contactError, parseBuild, type ContactKey } from './model';
import { FieldMsg, Section } from './Section';

type Contact = Settings['contact.info'];

/** Values are rendered only as input values (plain text); nothing here is ever HTML. */
export function ContactForm({ value }: { value: Contact }) {
  const init = (): Record<ContactKey, string> =>
    Object.fromEntries(CONTACT_FIELDS.map((f) => [f.key, value[f.key] ?? ''])) as Record<ContactKey, string>;
  const [draft, setDraft] = useState(init);
  const err = (f: (typeof CONTACT_FIELDS)[number]) => contactError(f.kind, f.max, draft[f.key]);
  const valid = CONTACT_FIELDS.every((f) => !err(f));
  const dirty = JSON.stringify(Object.fromEntries(CONTACT_FIELDS.map((f) => [f.key, draft[f.key].trim()]))) !== JSON.stringify(
    Object.fromEntries(CONTACT_FIELDS.map((f) => [f.key, (value[f.key] ?? '').trim()])),
  );
  const build = (): Contact => Object.fromEntries(CONTACT_FIELDS.map((f) => [f.key, draft[f.key].trim()])) as Contact;

  return (
    <Section settingKey="contact.info" title="اطلاعات تماس" dirty={dirty} valid={valid} build={build} sig={JSON.stringify(draft)}>
      <p className="text-sm text-foreground-secondary">همهٔ فیلدها اختیاری هستند.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {CONTACT_FIELDS.map((f) => {
          const long = f.key === 'address' || f.key === 'introText';
          const ltr = f.kind !== 'text';
          const common = {
            id: `ci-${f.key}`,
            value: draft[f.key],
            'aria-invalid': err(f) ? (true as const) : undefined,
            'aria-describedby': `ci-${f.key}-m`,
          };
          return (
            <div key={f.key} className={long ? 'flex flex-col gap-1 sm:col-span-2' : 'flex flex-col gap-1'}>
              <Label htmlFor={common.id}>{f.label}</Label>
              {long ? (
                <Textarea {...common} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
              ) : (
                <Input {...common} dir={ltr ? 'ltr' : undefined} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
              )}
              <FieldMsg id={`ci-${f.key}-m`} text={err(f)} />
            </div>
          );
        })}
      </div>
    </Section>
  );
}

export function VersionForm({ value }: { value: Settings['app.versionPolicy'] }) {
  const [raw, setRaw] = useState(String(value.minSupportedBuild));
  const n = parseBuild(raw);
  return (
    <Section
      settingKey="app.versionPolicy"
      title="حداقل نسخهٔ برنامه"
      dirty={n !== value.minSupportedBuild}
      valid={n !== null}
      build={() => ({ minSupportedBuild: n ?? 0 })}
      sig={raw}
    >
      <div className="flex max-w-xs flex-col gap-1">
        <Label htmlFor="vp-build">حداقل شمارهٔ ساخت پشتیبانی‌شده</Label>
        <Input id="vp-build" dir="ltr" inputMode="numeric" value={raw} aria-invalid={n === null ? true : undefined} aria-describedby="vp-build-m" onChange={(e) => setRaw(e.target.value)} />
        <FieldMsg id="vp-build-m" text={n === null ? MSG_BUILD : null} />
      </div>
    </Section>
  );
}

function flatten(v: unknown, path = ''): [string, string][] {
  if (v !== null && typeof v === 'object') {
    return Object.entries(v).flatMap(([k, x]) => flatten(x, path ? `${path}.${k}` : k));
  }
  return [[path, String(v)]];
}

/** Read-only: the OTP limits are shown, never edited here. */
export function OtpView({ value }: { value: Settings['otp.limits'] }) {
  const rows = flatten(value);
  return (
    <Card>
      <CardHeader>
        <CardTitle>محدودیت‌های OTP</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="mb-3 text-sm text-foreground-secondary">این مقادیر فقط نمایشی هستند و از این صفحه قابل تغییر نیستند.</p>
        <dl className="grid gap-2 sm:grid-cols-2">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm">
              <dt>
                <bdi dir="ltr">{k}</bdi>
              </dt>
              <dd>
                <bdi dir="ltr">{v}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
