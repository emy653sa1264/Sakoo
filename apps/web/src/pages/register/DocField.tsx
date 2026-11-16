import { FileDrop, FilePreviewRow } from '@/components/common/FileDrop';
import { MAX_UPLOAD_BYTES, type DocSpec, type FileMeta } from '@/lib/registration';
import { REQUIRED_LABEL } from '@/components/common/RequiredMark';
import { cn } from '@/lib/utils';

export interface DocFieldProps {
  spec: DocSpec;
  /** Stored file id, if uploaded. */
  fileId: string;
  meta?: FileMeta;
  error?: string;
  onUploaded: (id: string, meta: FileMeta) => void;
  onCleared: () => void;
  className?: string;
}

/** One document card (board 03 «بارگذاری مدارک»): drop zone until uploaded, then the file row. */
export function DocField({ spec, fileId, meta, error, onUploaded, onCleared, className }: DocFieldProps) {
  const required = !spec.optional;
  const title = spec.optional ? `${spec.title} (اختیاری)` : spec.title;
  return (
    <div className={cn('rounded-card border bg-white p-4', error ? 'border-danger/50' : 'border-line', className)}>
      {fileId ? (
        <>
          <p className={cn('mb-3 text-sm font-bold text-ink', required && REQUIRED_LABEL)}>{title}</p>
          <FilePreviewRow name={meta?.name ?? 'فایل بارگذاری‌شده'} size={meta?.size} phase="done" pct={100} onClear={onCleared} />
        </>
      ) : (
        <FileDrop
          kind={spec.kind}
          accept={spec.accept}
          title={title}
          required={required}
          hint={spec.hint}
          maxBytes={MAX_UPLOAD_BYTES}
          onUploaded={(f) => onUploaded(f.id, { name: f.originalName, size: f.size })}
        />
      )}
      {error && <p className="mt-2 text-[13px] text-danger">{error}</p>}
    </div>
  );
}
