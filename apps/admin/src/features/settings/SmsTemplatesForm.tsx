import { useState } from 'react';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { Settings } from '@/api/schemas';
import { SMS_PARAMS, SMS_REQUIRED, templateErrors } from './model';
import { Section } from './Section';

type Value = Settings['sms.templates'];

export default function SmsTemplatesForm({ value }: { value: Value }) {
  const [draft, setDraft] = useState<Value>(() => ({ ...value }));
  const codes = Object.keys(value);
  // A refetch may add a code the draft has never seen: default it from the stored value.
  const eff: Value = Object.fromEntries(codes.map((c) => [c, draft[c] ?? value[c]]));
  const errors = Object.fromEntries(codes.map((c) => [c, templateErrors(c, eff[c])]));
  const invalid = codes.filter((c) => errors[c].length > 0);
  const dirty = JSON.stringify(eff) !== JSON.stringify(value);

  return (
    <Section settingKey="sms.templates" title="متن پیامک‌ها" dirty={dirty} valid={invalid.length === 0} build={() => ({ ...eff })} sig={JSON.stringify(eff)}>
      {codes.map((c) => {
        const params = SMS_PARAMS[c] ?? [];
        const required = SMS_REQUIRED[c] ?? [];
        return (
          <div key={c} className="flex flex-col gap-1">
            <Label htmlFor={`tpl-${c}`}>{`قالب ${c}`}</Label>
            <Textarea
              id={`tpl-${c}`}
              value={eff[c]}
              aria-invalid={errors[c].length ? true : undefined}
              aria-describedby={`tpl-${c}-h tpl-${c}-m`}
              onChange={(e) => setDraft({ ...eff, [c]: e.target.value })}
            />
            <p id={`tpl-${c}-h`} className="text-xs text-foreground-secondary">
              {params.length ? (
                <>
                  پارامترهای مجاز: <bdi dir="ltr">{params.map((p) => `{${p}}`).join(' ')}</bdi>
                  {required.length ? (
                    <>
                      {' '}
                      (الزامی: <bdi dir="ltr">{required.map((p) => `{${p}}`).join(' ')}</bdi>)
                    </>
                  ) : null}
                </>
              ) : (
                'این پیام پارامتر ندارد.'
              )}
            </p>
            <ul id={`tpl-${c}-m`} aria-live="polite" className="text-xs text-danger">
              {errors[c].map((m) => (
                <li key={m} role="alert">
                  <bdi dir="ltr">{c}</bdi>
                  {': '}
                  {m}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </Section>
  );
}
