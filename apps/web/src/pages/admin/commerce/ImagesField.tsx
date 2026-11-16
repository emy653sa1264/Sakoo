import { ImagePlus, Loader2, X } from 'lucide-react';
import { useId, useState } from 'react';
import { uploadFile } from '@/lib/api';
import { cn } from '@/lib/utils';
import { errText, Thumb } from './parts';

const ACCEPT = 'image/jpeg,image/png,image/webp';
const MAX = 5 * 1024 * 1024;

/** Ordered list of uploaded image ids (photo kind; the API publishes them on save). */
export function ImagesField({ value, onChange, max = 8, label = 'افزودن تصویر' }: { value: string[]; onChange: (ids: string[]) => void; max?: number; label?: string }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const pick = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    if (file.size > MAX) return setError('حجم تصویر حداکثر ۵ مگابایت است.');
    setError(undefined);
    setBusy(true);
    try {
      const stored = await uploadFile('photo', file, () => {});
      onChange([...value, stored.id]);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {value.map((f, i) => (
          <div key={f} className="relative">
            <Thumb fileId={f} className="size-20" />
            {i === 0 && max > 1 && <span className="absolute start-1 bottom-1 rounded-pill bg-navy/80 px-1.5 text-[10px] text-white">اصلی</span>}
            <button
              type="button"
              aria-label={`حذف تصویر ${i + 1}`}
              onClick={() => onChange(value.filter((x) => x !== f))}
              className="absolute -top-1.5 -end-1.5 grid size-6 place-items-center rounded-full bg-danger text-white"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
        {value.length < max && (
          <label
            htmlFor={id}
            className={cn('grid size-20 cursor-pointer place-items-center rounded-control border border-dashed border-primary/40 bg-primary-50 text-primary', busy && 'pointer-events-none opacity-60')}
          >
            {busy ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <ImagePlus className="size-5" aria-hidden="true" />}
            <span className="sr-only">{label}</span>
          </label>
        )}
        <input id={id} type="file" accept={ACCEPT} aria-label={label} className="sr-only" onChange={(e) => (pick(e.target.files), (e.target.value = ''))} />
      </div>
      {error && <p className="mt-2 text-[13px] text-danger">{error}</p>}
    </div>
  );
}

/** Accessible on/off switch. */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('relative inline-flex h-6 w-11 shrink-0 items-center rounded-pill transition-colors disabled:opacity-50', checked ? 'bg-success' : 'bg-line')}
    >
      <span className={cn('absolute size-5 rounded-full bg-white shadow transition-all', checked ? 'start-[22px]' : 'start-0.5')} />
    </button>
  );
}
