import { useState } from 'react';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { Settings } from '@/api/schemas';
import { SMS_PARAMS, templateErrors } from './model';
import { Section } from './Section';

type Value = Settings['sms.templates'];

export default function SmsTemplatesForm({ value }: { value: Value }) {
  const [draft, setDraft] = useState<Value>(() => ({ ...value }));
  const codes = Object.keys(value);
  const errors = Object.fromEntries(codes.map((c) => [c, templateErrors(c, draft[c])]));
  const valid = codes.every((c) => errors[c].length === 0);
  const dirty = JSON.stringify(draft) !== JSON.stringify(value);

  return (
    <Section settingKey="sms.templates" title="متن پیامک‌ها" dirty={dirty} valid={valid} build={() => ({ ...draft })}>
      {codes.map((c) => {
        const params = SMS_PARAMS[c] ?? [];
        return (
          <div key={c} className="flex flex-col gap-1">
            <Label htmlFor={`tpl-${c}`}>{`قالب ${c}`}</Label>
            <Textarea
              id={`tpl-${c}`}
              value={draft[c]}
              aria-invalid={errors[c].length ? true : undefined}
              aria-describedby={`tpl-${c}-m`}
              onChange={(e) => setDraft({ ...draft, [c]: e.target.value })}
            />
            <p className="text-xs text-foreground-secondary">
              {params.length ? (
                <>
                  پارامترهای مجاز: <bdi dir="ltr">{params.map((p) => `{${p}}`).join(' ')}</bdi>
                </>
              ) : (
                'این پیام پارامتر ندارد.'
              )}
            </p>
            <ul id={`tpl-${c}-m`} className="text-xs text-danger">
              {errors[c].map((m) => (
                <li key={m} role="alert">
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
