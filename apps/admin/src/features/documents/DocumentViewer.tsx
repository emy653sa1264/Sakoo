import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { fetchSignedUrl } from './useDocuments';
import { viewKind } from './model';

type ViewState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'ready'; url: string; expiresAt: number }
  | { phase: 'expired' }
  | { phase: 'error' };

const MAX_TIMER = 2_147_483_647;

/**
 * Document viewer. SECURITY: the signed URL is requested only when the reviewer clicks «مشاهدهٔ مدرک», lives only in
 * this component's state (not in React Query, URL, title, storage or logs) and is dropped when the viewer closes
 * or unmounts. Images use <img referrerpolicy="no-referrer">; PDFs open only through a noopener link.
 */
export function DocumentViewer({ docId, mime }: { docId: string; mime: string | undefined }) {
  const [state, setState] = useState<ViewState>({ phase: 'idle' });
  const ctl = useRef<AbortController | null>(null);
  const kind = viewKind(mime);

  const cancel = () => {
    ctl.current?.abort();
    ctl.current = null;
  };

  const load = useCallback(async () => {
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    setState({ phase: 'loading' });
    try {
      const r = await fetchSignedUrl(docId, c.signal);
      if (c.signal.aborted) return;
      setState({ phase: 'ready', url: r.url, expiresAt: Date.parse(r.expiresAt) });
    } catch {
      // Never surface the error object (it could carry request details): only a generic message.
      if (!c.signal.aborted) setState({ phase: 'error' });
    }
  }, [docId]);

  const close = () => {
    cancel();
    setState({ phase: 'idle' });
  };

  useEffect(() => cancel, []);

  const expiresAt = state.phase === 'ready' ? state.expiresAt : null;
  useEffect(() => {
    if (expiresAt === null) return;
    const t = setTimeout(() => setState({ phase: 'expired' }), Math.min(Math.max(0, expiresAt - Date.now()), MAX_TIMER));
    return () => clearTimeout(t);
  }, [expiresAt]);

  if (kind === 'other') {
    return <p className="text-sm text-foreground-secondary">این نوع فایل در سامانه قابل نمایش نیست.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {state.phase === 'idle' ? (
        <div>
          <Button onClick={() => void load()}>مشاهدهٔ مدرک</Button>
        </div>
      ) : null}
      {state.phase === 'loading' ? (
        <p role="status" className="text-sm text-foreground-secondary">
          در حال دریافت مدرک…
        </p>
      ) : null}
      {state.phase === 'error' ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-danger">
            دریافت مدرک ممکن نشد.
          </p>
          <Button variant="outline" onClick={() => void load()}>
            تلاش مجدد
          </Button>
          <Button variant="ghost" onClick={close}>
            بستن مدرک
          </Button>
        </div>
      ) : null}
      {state.phase === 'expired' ? (
        <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="text-sm text-danger">
            پیوند منقضی شده است
          </p>
          <Button variant="outline" onClick={() => void load()}>
            تلاش مجدد
          </Button>
          <Button variant="ghost" onClick={close}>
            بستن مدرک
          </Button>
        </div>
      ) : null}
      {state.phase === 'ready' ? (
        <div className="flex flex-col gap-3">
          {kind === 'image' ? (
            <img
              src={state.url}
              alt="تصویر مدرک"
              referrerPolicy="no-referrer"
              draggable={false}
              onError={() => setState({ phase: 'expired' })}
              className="max-h-[70vh] max-w-full self-start rounded-md border border-border object-contain"
            />
          ) : (
            <a
              href={state.url}
              target="_blank"
              rel="noopener noreferrer"
              className="w-fit font-medium text-primary underline focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              باز کردن PDF در زبانهٔ جدید
            </a>
          )}
          <div>
            <Button variant="outline" onClick={close}>
              بستن مدرک
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
