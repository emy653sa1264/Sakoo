import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { MSG_OFFLINE, toPersianDigits } from '@sakko/web-common';
import { apiClient } from '@/api/client';
import { Button } from '@/components/ui/button';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import { completeDocument, deleteDocument, describeError, isSessionExpired, listDocuments, requestUploadUrl } from './api';
import {
  DOC_LABELS, ROLE_DOCS, formatsLabel, isDocType, limitFor, validateFile,
  type DocLimits, type DocType, type Role,
} from './model';
import { uploadToPresigned } from './upload';

export type DocPhase = 'idle' | 'uploading' | 'completing' | 'uploaded' | 'failed';
export interface DocState {
  phase: DocPhase;
  progress: number;
  documentId?: string;
  fileName?: string;
  error?: string;
  /** The failure happened after a network attempt, so retrying the same file makes sense. */
  retryable?: boolean;
}
const IDLE: DocState = { phase: 'idle', progress: 0 };

const LimitsSchema = z.object({
  'documents.limits': z.record(z.string(), z.object({ maxBytes: z.number().positive(), mime: z.array(z.string()).min(1) })),
});

/** `documents.limits` from the public settings; undefined (-> v1.1 defaults) when absent or on any failure. */
export function useDocumentLimits(): DocLimits | undefined {
  const q = useQuery({
    queryKey: ['settings', 'public', 'documents.limits'],
    queryFn: async ({ signal }): Promise<DocLimits | null> => {
      const r = LimitsSchema.safeParse(await apiClient.request('GET', '/api/settings/public', undefined, { signal }));
      return r.success ? r.data['documents.limits'] : null;
    },
    staleTime: 5 * 60_000,
  });
  return q.data ?? undefined;
}

/**
 * Per-document upload state machine. Lives in the flow (not in the step) so uploads and statuses survive navigating
 * between steps. Files are kept only in memory (never persisted). One in-flight operation per document type.
 */
export function useDocuments(opts: { token: string | null; role: Role | null; limits: DocLimits | undefined; onExpired: () => void }) {
  const { token, role, limits, onExpired } = opts;
  const [states, setStates] = useState<Record<string, DocState>>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const busy = useRef(new Set<string>());
  const files = useRef(new Map<string, File>());
  const abort = useRef(new AbortController());
  const expired = useRef(onExpired);
  expired.current = onExpired;

  const patch = useCallback((type: string, p: Partial<DocState>) => setStates((s) => ({ ...s, [type]: { ...(s[type] ?? IDLE), ...p } })), []);

  useEffect(() => {
    const ac = new AbortController();
    abort.current = ac;
    return () => ac.abort();
  }, []);

  const fail = useCallback(
    (type: string, e: unknown) => {
      if (isSessionExpired(e)) return expired.current();
      patch(type, { phase: 'failed', error: describeError(e), retryable: true });
    },
    [patch],
  );

  /** Statuses already on the server (after a reload or a resumed draft). */
  const hydrate = useCallback(async () => {
    if (!token) return;
    setLoadError(null);
    try {
      const list = await listDocuments(token, abort.current.signal);
      setStates((prev) => {
        const next = { ...prev };
        for (const d of list) {
          if (!isDocType(d.type) || next[d.type]?.phase === 'uploading' || next[d.type]?.phase === 'completing') continue;
          if (d.status === 'uploaded' || d.status === 'approved') next[d.type] = { phase: 'uploaded', progress: 100, documentId: d.id };
          else if (d.status === 'rejected' || d.status === 'rejected_content')
            next[d.type] = { phase: 'failed', progress: 0, documentId: d.id, error: d.rejectReason ? `رد شد: ${d.rejectReason}` : 'مدرک پذیرفته نشد؛ فایل دیگری بارگذاری کنید' };
          else next[d.type] = { phase: 'idle', progress: 0, documentId: d.id };
        }
        return next;
      });
    } catch (e) {
      if (abort.current.signal.aborted) return;
      if (isSessionExpired(e)) expired.current();
      else setLoadError(describeError(e));
    }
  }, [token]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const upload = useCallback(
    async (type: DocType, file: File) => {
      if (!token || busy.current.has(type)) return;
      // Local pre-validation: a rejected file never reaches the network.
      const problem = validateFile(file, limitFor(limits, type));
      if (problem) return patch(type, { phase: 'failed', progress: 0, error: problem, fileName: file.name });
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return patch(type, { phase: 'failed', progress: 0, error: MSG_OFFLINE, fileName: file.name });
      busy.current.add(type);
      files.current.set(type, file);
      patch(type, { phase: 'uploading', progress: 0, error: undefined, retryable: false, fileName: file.name });
      try {
        const target = await requestUploadUrl(token, { type, fileName: file.name, size: file.size, mime: file.type });
        patch(type, { documentId: target.documentId });
        await uploadToPresigned(target.upload, file, (progress) => patch(type, { progress }), abort.current.signal);
        patch(type, { phase: 'completing', progress: 100 });
        const done = await completeDocument(token, target.documentId);
        if (done.status === 'uploaded' || done.status === 'approved') patch(type, { phase: 'uploaded', progress: 100, documentId: done.id });
        else patch(type, { phase: 'failed', progress: 0, error: 'مدرک پذیرفته نشد؛ فایل دیگری بارگذاری کنید' });
      } catch (e) {
        if (abort.current.signal.aborted) return;
        fail(type, e);
      } finally {
        busy.current.delete(type);
      }
    },
    [token, limits, patch, fail],
  );

  const retry = useCallback(
    (type: DocType) => {
      const f = files.current.get(type);
      if (f) void upload(type, f);
    },
    [upload],
  );

  const remove = useCallback(
    async (type: DocType) => {
      const id = states[type]?.documentId;
      if (!token || !id || busy.current.has(type)) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return patch(type, { error: MSG_OFFLINE });
      busy.current.add(type);
      try {
        await deleteDocument(token, id);
        files.current.delete(type);
        setStates((s) => ({ ...s, [type]: IDLE }));
      } catch (e) {
        if (abort.current.signal.aborted) return;
        if (isSessionExpired(e)) expired.current();
        else patch(type, { error: describeError(e) });
      } finally {
        busy.current.delete(type);
      }
    },
    [token, states, patch],
  );

  const required = role ? ROLE_DOCS[role].required : [];
  const missing = required.filter((t) => states[t]?.phase !== 'uploaded');
  const anyBusy = Object.values(states).some((s) => s.phase === 'uploading' || s.phase === 'completing');
  return { states, upload, retry, remove, hydrate, loadError, missing, anyBusy };
}
export type DocumentsApi = ReturnType<typeof useDocuments>;

const quantised = (p: number) => Math.min(100, Math.floor(p / 10) * 10);

export function DocumentsStep({
  role,
  docs,
  limits,
  serverMissing,
  onNext,
}: {
  role: Role;
  docs: DocumentsApi;
  limits: DocLimits | undefined;
  serverMissing: string[];
  onNext: () => void;
}) {
  const { required, optional } = ROLE_DOCS[role];
  const missingNames = docs.missing.map((t) => DOC_LABELS[t]);
  const serverNames = serverMissing.map((t) => (isDocType(t) ? DOC_LABELS[t] : t));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-foreground-secondary">مدارک خود را همین‌جا بارگذاری کنید. مدارک الزامی را باید پیش از ادامه بارگذاری کنید.</p>
      {docs.loadError ? (
        <div role="alert" className="flex flex-col gap-2 rounded-md bg-danger-soft p-3 text-sm text-danger-soft-foreground">
          <p>{docs.loadError}</p>
          <button type="button" onClick={() => void docs.hydrate()} className={cn('min-h-10 self-start rounded-md border border-input-border bg-surface px-3 text-foreground', FOCUS_RING)}>
            تلاش دوباره
          </button>
        </div>
      ) : null}
      {serverNames.length > 0 ? (
        <div role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-danger-soft-foreground">
          <p>این مدارک الزامی هنوز ثبت نشده‌اند:</p>
          <ul className="ms-5 list-disc">
            {serverNames.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <ul aria-label="فهرست مدارک" className="flex flex-col gap-3">
        {[...required.map((t) => [t, true] as const), ...optional.map((t) => [t, false] as const)].map(([type, isRequired]) => (
          <DocumentRow key={type} type={type} required={isRequired} state={docs.states[type] ?? IDLE} limits={limits} docs={docs} />
        ))}
      </ul>
      {missingNames.length > 0 ? (
        <p className="text-sm text-foreground-secondary" data-testid="docs-missing">
          مدارک الزامی باقی‌مانده: {missingNames.join('، ')}
        </p>
      ) : null}
      <Button type="button" disabled={docs.missing.length > 0 || docs.anyBusy} onClick={onNext}>
        ادامه به تأیید موبایل
      </Button>
    </div>
  );
}

function DocumentRow({ type, required, state, limits, docs }: { type: DocType; required: boolean; state: DocState; limits: DocLimits | undefined; docs: DocumentsApi }) {
  const label = DOC_LABELS[type];
  const limit = limitFor(limits, type);
  const inputRef = useRef<HTMLInputElement>(null);
  const working = state.phase === 'uploading' || state.phase === 'completing';
  const statusText =
    state.phase === 'uploaded' ? 'بارگذاری شد' : state.phase === 'uploading' ? 'در حال بارگذاری' : state.phase === 'completing' ? 'در حال بررسی فایل' : state.phase === 'failed' ? 'ناموفق' : 'بارگذاری نشده';
  const limitMb = Number((limit.maxBytes / (1024 * 1024)).toFixed(1));

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4" data-doc={type}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">{label}</h3>
        <span className={cn('rounded-full px-2 py-0.5 text-xs', required ? 'bg-primary-soft text-primary-soft-foreground' : 'bg-muted text-foreground-secondary')}>{required ? 'الزامی' : 'اختیاری'}</span>
      </div>
      <p className="text-xs text-foreground-secondary">
        فرمت‌های مجاز: {formatsLabel(limit)} — حداکثر {toPersianDigits(String(limitMb))} مگابایت
      </p>
      <p className="text-sm" data-testid={`doc-status-${type}`}>
        وضعیت: {statusText}
        {state.fileName ? <bdi dir="ltr" className="ms-2 text-xs text-foreground-secondary">{state.fileName}</bdi> : null}
      </p>
      {working ? (
        <div className="flex flex-col gap-1">
          <progress value={state.progress} max={100} aria-label={`پیشرفت بارگذاری ${label}`} className="h-2 w-full" />
          <p role="status" aria-live="polite" className="text-xs text-foreground-secondary">
            {state.phase === 'completing' ? 'در حال بررسی فایل…' : `${toPersianDigits(String(quantised(state.progress)))}٪ بارگذاری شد`}
          </p>
        </div>
      ) : null}
      {state.error ? (
        <p role="alert" className="text-sm text-danger-soft-foreground">
          {state.error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm">
          <span className="sr-only">{state.phase === 'uploaded' ? `جایگزینی فایل ${label}` : `انتخاب فایل ${label}`}</span>
          <input
            ref={inputRef}
            type="file"
            accept={limit.mime.join(',')}
            capture={type === 'profile_photo' ? 'user' : undefined}
            disabled={working}
            aria-label={state.phase === 'uploaded' ? `جایگزینی فایل ${label}` : `انتخاب فایل ${label}`}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void docs.upload(type, f);
            }}
            className={cn('max-w-full text-sm', FOCUS_RING)}
          />
        </label>
        {state.phase === 'failed' && state.retryable ? (
          <button type="button" onClick={() => docs.retry(type)} className={cn('min-h-10 rounded-md border border-input-border bg-surface px-3 text-sm text-foreground', FOCUS_RING)}>
            تلاش دوباره
          </button>
        ) : null}
        {state.documentId && !working ? (
          <button type="button" onClick={() => void docs.remove(type)} className={cn('min-h-10 rounded-md border border-input-border bg-surface px-3 text-sm text-danger', FOCUS_RING)}>
            حذف {label}
          </button>
        ) : null}
      </div>
    </li>
  );
}
