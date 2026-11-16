import { AlertTriangle, Check, FileText, Loader2, Upload, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { ApiError, uploadFile, type StoredFileDto } from '@/lib/api';
import { faFileSize } from '@/lib/format';
import { REQUIRED_LABEL } from '@/components/common/RequiredMark';
import { cn } from '@/lib/utils';
import { Progress } from '@/components/ui/progress';

export interface FileDropProps {
  kind: 'photo' | 'document';
  /** e.g. `image/jpeg,image/png,application/pdf` */
  accept?: string;
  title: string;
  /** Marks the drop zone as a required document (red asterisk after the title + `aria-required`). */
  required?: boolean;
  hint?: string;
  onUploaded: (file: StoredFileDto) => void;
  onCleared?: () => void;
  /** Max bytes checked client-side before upload. */
  maxBytes?: number;
  disabled?: boolean;
  className?: string;
}

type State =
  | { phase: 'idle' }
  | { phase: 'uploading' | 'done'; name: string; size: number; pct: number; preview?: string }
  | { phase: 'error'; name?: string; size?: number; message: string; preview?: string };

/** Dashed drop zone + preview row with progress (board 01 «بارگذاری مدرک»). */
export function FileDrop({ kind, accept, title, required, hint, onUploaded, onCleared, maxBytes, disabled, className }: FileDropProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ phase: 'idle' });
  const [over, setOver] = useState(false);
  const previewRef = useRef<string | undefined>(undefined);

  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  async function handle(file: File | undefined) {
    if (!file) return;
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    const preview = file.type.startsWith('image/') && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : undefined;
    previewRef.current = preview;
    if (maxBytes && file.size > maxBytes) {
      setState({ phase: 'error', name: file.name, size: file.size, preview, message: `حجم فایل بیشتر از ${faFileSize(maxBytes)} است.` });
      return;
    }
    setState({ phase: 'uploading', name: file.name, size: file.size, pct: 0, preview });
    try {
      const stored = await uploadFile(kind, file, (pct) =>
        setState((s) => (s.phase === 'uploading' ? { ...s, pct } : s)),
      );
      setState({ phase: 'done', name: file.name, size: file.size, pct: 100, preview });
      onUploaded(stored);
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'بارگذاری انجام نشد. دوباره تلاش کنید.';
      setState({ phase: 'error', name: file.name, size: file.size, preview, message });
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    if (!disabled) void handle(e.dataTransfer.files?.[0]);
  }

  function clear() {
    setState({ phase: 'idle' });
    if (inputRef.current) inputRef.current.value = '';
    onCleared?.();
  }

  const hasFile = state.phase !== 'idle' && 'name' in state && state.name;

  return (
    <div className={cn('space-y-3', className)}>
      <label
        htmlFor={id}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cn(
          'flex min-h-24 cursor-pointer items-center gap-4 rounded-card border-2 border-dashed border-primary/25 bg-primary-50 p-4 transition-colors sm:p-5',
          over && 'border-primary bg-primary-50/70',
          disabled && 'cursor-not-allowed opacity-60',
        )}
      >
        <span className="min-w-0 flex-1">
          <span className={cn('block font-bold text-ink', required && REQUIRED_LABEL)}>{title}</span>
          {hint && <span className="mt-1 block text-[13px] text-ink-2">{hint}</span>}
        </span>
        <span className="grid size-12 shrink-0 place-items-center rounded-control bg-white text-primary shadow-sm">
          <Upload className="size-5" aria-hidden="true" />
        </span>
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          disabled={disabled}
          aria-label={title}
          aria-required={required || undefined}
          className="sr-only"
          onChange={(e) => void handle(e.target.files?.[0])}
        />
      </label>

      {hasFile && (
        <FilePreviewRow
          name={state.name!}
          size={state.size}
          preview={state.preview}
          phase={state.phase as 'uploading' | 'done' | 'error'}
          pct={state.phase === 'error' ? 0 : state.pct}
          error={state.phase === 'error' ? state.message : undefined}
          onClear={clear}
        />
      )}
    </div>
  );
}

export interface FilePreviewRowProps {
  name: string;
  size?: number;
  preview?: string;
  phase: 'uploading' | 'done' | 'error';
  pct: number;
  error?: string;
  onClear?: () => void;
  className?: string;
}

/** Uploaded-file row: thumbnail, name, Persian size, progress / error (board 01 «عکس-۳x۴.jpg ۱٫۲ مگابایت»). */
export function FilePreviewRow({ name, size, preview, phase, pct, error, onClear, className }: FilePreviewRowProps) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-card border bg-white p-3',
        phase === 'error' ? 'border-danger/40' : 'border-line',
        className,
      )}
    >
      <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-gradient-to-b from-[#C9CEE6] to-[#A9B0D3]">
        {preview ? <img src={preview} alt="" className="size-full object-cover" /> : <FileText className="size-5 text-white" aria-hidden="true" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-3">
          <span dir="auto" className="truncate text-sm font-bold text-ink">
            {name}
          </span>
          {size !== undefined && <span className="shrink-0 text-[13px] text-ink-2">{faFileSize(size)}</span>}
        </div>
        {phase === 'error' ? (
          <p role="alert" className="mt-1.5 flex items-center gap-1 text-[13px] text-danger">
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        ) : (
          <Progress value={pct} className="mt-2 h-1.5 bg-line/60" indicatorClassName="bg-success" aria-label={`پیشرفت بارگذاری ${name}`} />
        )}
      </div>
      <span className="shrink-0">
        {phase === 'uploading' && <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />}
        {phase === 'done' &&
          (onClear ? (
            <button type="button" onClick={onClear} aria-label="حذف فایل" className="group grid size-8 place-items-center rounded-full">
              <Check className="size-4 text-success group-hover:hidden" aria-hidden="true" />
              <X className="hidden size-4 text-ink-2 group-hover:block" aria-hidden="true" />
            </button>
          ) : (
            <Check className="size-4 text-success" aria-label="بارگذاری کامل شد" />
          ))}
        {phase === 'error' && onClear && (
          <button type="button" onClick={onClear} aria-label="حذف فایل" className="grid size-8 place-items-center rounded-full text-ink-2">
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </span>
    </div>
  );
}
