import { Plus } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, ApiError } from '@/lib/api';
import type { NamedItem } from '@/lib/queries';

export type SuggestedDiscipline = NamedItem & { pending: boolean };

export const suggestDiscipline = (name: string) =>
  api<SuggestedDiscipline>('/reference/disciplines', { method: 'POST', body: { name } });

/**
 * «رشتهٔ من در فهرست نیست»: a link that opens a small input. The server returns the existing sport when the name
 * matches one, or a new suggestion that an admin publishes when approving the application.
 */
export function SuggestDiscipline({ onAdded, disabled }: { onAdded: (d: SuggestedDiscipline) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const add = async () => {
    if (name.trim().length < 2) return setError('نام رشته دست‌کم ۲ حرف است.');
    setBusy(true);
    setError(null);
    try {
      onAdded(await suggestDiscipline(name));
      setName('');
      setOpen(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'افزودن رشته ممکن نشد.');
    } finally {
      setBusy(false);
    }
  };
  // Enter adds the sport instead of submitting the registration form.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void add();
    }
  };

  if (!open) {
    return (
      <button type="button" disabled={disabled} onClick={() => setOpen(true)} className="text-sm font-bold text-primary hover:underline disabled:opacity-40">
        رشتهٔ من در فهرست نیست
      </button>
    );
  }
  return (
    <div className="space-y-2 rounded-control border border-line bg-surface/50 p-3">
      <label htmlFor="suggest-discipline" className="block text-sm font-bold text-ink">
        نام رشتهٔ ورزشی
      </label>
      <div className="flex gap-2">
        <Input
          id="suggest-discipline"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={onKey}
          maxLength={40}
          placeholder="مثلاً پارکور"
          aria-invalid={error ? true : undefined}
          aria-describedby="suggest-discipline-msg"
          autoFocus
        />
        <Button type="button" onClick={() => void add()} disabled={busy} className="shrink-0">
          <Plus data-icon="inline-start" aria-hidden="true" />
          افزودن
        </Button>
      </div>
      <p id="suggest-discipline-msg" className={error ? 'text-[13px] text-danger' : 'text-[13px] text-ink-2'}>
        {error ?? 'رشتهٔ تازه همراه درخواست شما بررسی و پس از تأیید به فهرست سِکو اضافه می‌شود.'}
      </p>
    </div>
  );
}
