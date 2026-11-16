import { AlertTriangle, Camera, Check, FolderOpen, Info } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Progress } from '@/components/ui/progress';
import { ApiError, uploadFile, type StoredFileDto } from '@/lib/api';
import { faFileSize, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  durationState,
  MAX_SECONDS,
  MAX_VIDEO_BYTES,
  MIN_SECONDS,
  probeVideo,
  qualityLabel,
  qualityState,
  VIDEO_ACCEPT,
  type CheckState,
  type VideoInfo,
} from './video';

type Upload =
  | { phase: 'idle' }
  | { phase: 'uploading'; file: File; pct: number }
  | { phase: 'done'; file: File; stored: StoredFileDto }
  | { phase: 'error'; message: string };

/** Board 07 camera guide: grid, dashed 180° arc and the floor line. */
function GuideFrame({ preview }: { preview?: string }) {
  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-card bg-gradient-to-b from-navy to-[#1E2A6B]">
      {preview ? (
        <video src={preview} controls playsInline muted className="absolute inset-0 size-full bg-black object-contain" aria-label="پیش‌نمایش ویدیو" />
      ) : (
        <>
          <svg viewBox="0 0 400 300" className="absolute inset-0 size-full" aria-hidden="true" preserveAspectRatio="none">
            {[100, 200, 300].map((x) => (
              <line key={x} x1={x} y1="0" x2={x} y2="300" stroke="white" strokeOpacity="0.07" />
            ))}
            {[100, 200].map((y) => (
              <line key={y} x1="0" y1={y} x2="400" y2={y} stroke="white" strokeOpacity="0.07" />
            ))}
            <path d="M70 250 A130 130 0 0 1 330 250" fill="none" stroke="#E8A317" strokeWidth="3" strokeDasharray="10 8" />
            <line x1="40" y1="250" x2="360" y2="250" stroke="white" strokeOpacity="0.55" strokeWidth="2" />
          </svg>
          <p className="absolute inset-x-3 top-3 rounded-pill bg-black/25 px-3 py-1.5 text-center text-[12px] text-white/85">
            کف پا را با راهنمای افقی هم‌تراز کنید
          </p>
        </>
      )}
    </div>
  );
}

function CheckRow({ state, children }: { state: CheckState; children: React.ReactNode }) {
  return (
    <li
      className={cn(
        'flex items-center gap-3 rounded-card border p-3.5 text-sm',
        state === 'ok' ? 'border-line bg-white text-ink' : 'border-warning/30 bg-warning-50 text-ink',
      )}
    >
      <span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-white', state === 'ok' ? 'bg-success' : 'bg-warning')}>
        {state === 'ok' ? <Check className="size-3.5" strokeWidth={3} aria-hidden="true" /> : <AlertTriangle className="size-3.5" aria-hidden="true" />}
      </span>
      <span>{children}</span>
      <span className="sr-only">{state === 'ok' ? '(مناسب)' : '(هشدار)'}</span>
    </li>
  );
}

const mb = (bytes: number) => faNum(Math.round(bytes / 1024 / 1024));

/**
 * Pick or record a video (native camera capture on phones), check it locally, upload with progress.
 * Calls `onChange` with the stored file once uploaded (or undefined while not ready).
 */
export function VideoCapture({ onChange }: { onChange: (file: StoredFileDto | undefined) => void }) {
  const id = useId();
  const [upload, setUpload] = useState<Upload>({ phase: 'idle' });
  const [info, setInfo] = useState<VideoInfo | null | undefined>(undefined);
  const [preview, setPreview] = useState<string>();
  const run = useRef(0);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function pick(file: File | undefined) {
    if (!file) return;
    const n = ++run.current;
    onChange(undefined);
    setInfo(undefined);
    if (file.size > MAX_VIDEO_BYTES) {
      setUpload({ phase: 'error', message: 'حجم ویدیو حداکثر ۱۰۰ مگابایت است.' });
      return;
    }
    setPreview(typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : undefined);
    void probeVideo(file).then((i) => n === run.current && setInfo(i));
    setUpload({ phase: 'uploading', file, pct: 0 });
    try {
      const stored = await uploadFile('video', file, (pct) => n === run.current && setUpload((u) => (u.phase === 'uploading' ? { ...u, pct } : u)));
      if (n !== run.current) return;
      setUpload({ phase: 'done', file, stored });
      onChange(stored);
    } catch (e) {
      if (n !== run.current) return;
      setUpload({ phase: 'error', message: e instanceof ApiError ? e.message : 'بارگذاری انجام نشد. دوباره تلاش کنید.' });
    }
  }

  const busy = upload.phase === 'uploading';
  const pickers = [
    { key: 'camera', label: 'ضبط ویدیو', aria: 'ضبط ویدیو با دوربین', icon: Camera, capture: true },
    { key: 'gallery', label: 'انتخاب از گالری', aria: 'انتخاب ویدیو از گالری', icon: FolderOpen, capture: false },
  ];

  return (
    <div className="space-y-3">
      <GuideFrame preview={preview} />

      <div className="grid grid-cols-2 gap-2">
        {pickers.map((p) => (
          <label
            key={p.key}
            htmlFor={`${id}-${p.key}`}
            className={cn(
              'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-control border text-sm font-bold',
              p.capture ? 'border-primary bg-primary-50 text-primary' : 'border-line bg-white text-ink',
              busy && 'pointer-events-none opacity-60',
            )}
          >
            <p.icon className="size-4" aria-hidden="true" />
            {p.label}
            <input
              id={`${id}-${p.key}`}
              type="file"
              accept={VIDEO_ACCEPT}
              {...(p.capture ? { capture: 'environment' as const } : {})}
              aria-label={p.aria}
              disabled={busy}
              className="sr-only"
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        ))}
      </div>

      <ul className="space-y-2">
        {info ? (
          <>
            <CheckRow state={qualityState(info)}>
              {qualityState(info) === 'ok' ? `کیفیت ${qualityLabel(info)}` : `کیفیت ${qualityLabel(info)}؛ حداقل 720p لازم است`}
            </CheckRow>
            <CheckRow state={durationState(info)}>
              {`مدت ${faNum(Math.round(info.duration))} ثانیه (${faNum(MIN_SECONDS)} تا ${faNum(MAX_SECONDS)})`}
            </CheckRow>
          </>
        ) : info === null ? (
          <li className="flex items-center gap-2 rounded-card bg-surface p-3.5 text-[13px] text-ink-2">
            <Info className="size-4 shrink-0" aria-hidden="true" />
            بررسی خودکار کیفیت در این مرورگر ممکن نشد؛ داوران آن را بررسی می‌کنند.
          </li>
        ) : null}
        <CheckRow state="warn">نور کافی و پس‌زمینهٔ ساده؛ اگر می‌توانید رو به پنجره ضبط کنید.</CheckRow>
      </ul>

      {upload.phase === 'error' && (
        <p role="alert" className="flex items-center gap-2 rounded-card border border-danger/30 bg-danger-50 p-3.5 text-sm text-danger">
          <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
          {upload.message}
        </p>
      )}

      {(upload.phase === 'uploading' || upload.phase === 'done') && (
        <div className="rounded-card border border-line bg-white p-4" aria-live="polite">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="font-bold text-ink">{upload.phase === 'done' ? 'بارگذاری کامل شد' : 'در حال بارگذاری'}</span>
            <span className="font-bold text-ink">{faNum(upload.phase === 'done' ? 100 : upload.pct)}٪</span>
          </div>
          <Progress
            value={upload.phase === 'done' ? 100 : upload.pct}
            className="mt-2.5 h-1.5"
            indicatorClassName={upload.phase === 'done' ? 'bg-success' : 'bg-primary'}
            aria-label="پیشرفت بارگذاری ویدیو"
          />
          <p className="mt-2 text-[12px] text-ink-2">
            {upload.phase === 'done'
              ? `${upload.file.name} · ${faFileSize(upload.file.size)}`
              : `${mb((upload.file.size * upload.pct) / 100)} از ${faFileSize(upload.file.size)} · صفحه را تا پایان بارگذاری نبندید`}
          </p>
        </div>
      )}
    </div>
  );
}
