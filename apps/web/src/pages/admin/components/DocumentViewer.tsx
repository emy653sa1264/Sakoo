import type { ApplicationItemKey } from '@seko/shared';
import { ChevronLeft, ChevronRight, Download, FileWarning, Loader2, ZoomIn } from 'lucide-react';
import { useState } from 'react';
import { DOC_LABEL } from '@/features/admin/labels';
import type { FileMetaDto } from '@/features/admin/types';
import { useFileBlob } from '@/features/admin/useFileBlob';
import { faFileSize, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface ViewerDoc {
  key: ApplicationItemKey;
  file: FileMetaDto;
}

const typeLabel = (mime: string) => (mime === 'application/pdf' ? 'PDF' : mime.startsWith('image/') ? mime.slice(6).toUpperCase().replace('JPEG', 'JPG') : 'فایل');

function Preview({ doc }: { doc: ViewerDoc }) {
  const label = DOC_LABEL[doc.key];
  const { url, isLoading, error } = useFileBlob(doc.file.id);
  const [broken, setBroken] = useState(false);
  if (isLoading)
    return (
      <div className="grid h-full place-items-center text-primary" role="status" aria-label="در حال دریافت مدرک">
        <Loader2 className="size-6 animate-spin" aria-hidden="true" />
      </div>
    );
  if (error || !url || broken)
    return (
      <div className="grid h-full place-items-center px-6 text-center text-sm text-danger">
        <span className="flex flex-col items-center gap-2">
          <FileWarning className="size-6" aria-hidden="true" />
          {(error as Error | null)?.message ?? 'نمایش مدرک ممکن نشد.'}
        </span>
      </div>
    );
  return (
    <>
      {doc.file.mime.startsWith('image/') ? (
        <img src={url} alt={label} onError={() => setBroken(true)} className="size-full object-contain" />
      ) : doc.file.mime === 'application/pdf' ? (
        <iframe src={url} title={label} className="size-full border-0 bg-white" />
      ) : (
        <div className="grid h-full place-items-center text-sm text-ink-2">پیش‌نمایش این نوع فایل ممکن نیست؛ آن را دانلود کنید.</div>
      )}
      <div className="absolute bottom-3 start-3 flex gap-2">
        <a
          href={url}
          target="_blank"
          rel="noopener"
          aria-label="بزرگ‌نمایی"
          className="grid size-9 place-items-center rounded-control bg-white text-ink shadow-card hover:bg-surface"
        >
          <ZoomIn className="size-4" aria-hidden="true" />
        </a>
        <a
          href={url}
          download={doc.file.originalName}
          aria-label="دانلود"
          className="grid size-9 place-items-center rounded-control bg-white text-ink shadow-card hover:bg-surface"
        >
          <Download className="size-4" aria-hidden="true" />
        </a>
      </div>
    </>
  );
}

/** Board 06 document card: large preview with zoom/download, caption «نام مدرک · PDF · ۱ از ۲». */
export function DocumentViewer({ docs, className }: { docs: ViewerDoc[]; className?: string }) {
  const [i, setI] = useState(0);
  if (!docs.length) return null;
  const idx = Math.min(i, docs.length - 1);
  const doc = docs[idx];
  return (
    <section aria-label="مدارک" className={cn('overflow-hidden rounded-card border border-line', className)}>
      <div className="relative aspect-[4/3] bg-surface">
        <Preview key={doc.file.id} doc={doc} />
        {docs.length > 1 && (
          <div className="absolute top-3 end-3 flex gap-1.5">
            <button
              type="button"
              aria-label="مدرک قبلی"
              disabled={idx === 0}
              onClick={() => setI(idx - 1)}
              className="grid size-9 place-items-center rounded-control bg-white text-ink shadow-card disabled:opacity-40"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="مدرک بعدی"
              disabled={idx === docs.length - 1}
              onClick={() => setI(idx + 1)}
              className="grid size-9 place-items-center rounded-control bg-white text-ink shadow-card disabled:opacity-40"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line bg-white px-4 py-3">
        <span className="truncate text-sm font-bold text-ink">{DOC_LABEL[doc.key]}</span>
        <span className="shrink-0 text-caption text-ink-2" title={faFileSize(doc.file.size)}>
          {typeLabel(doc.file.mime)} · {faNum(`${idx + 1} از ${docs.length}`)}
        </span>
      </div>
    </section>
  );
}
