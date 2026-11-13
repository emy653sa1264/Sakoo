import { useRef, useState } from 'react';
import { EmptyState, ErrorState, Forbidden } from '@sakko/web-common';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Ltr } from '@/components/ltr';
import { ReasonDialog } from '@/components/reason-dialog';
import { ApiError, messageOf } from '@/api/errors';
import type { Sport } from '@/api/schemas';
import { CatalogTabs } from './CatalogTabs';
import { ORDER_MSG, nameError, normalizeName, parseOrder, slugError } from './model';
import { useAddSport, useAdminSports, useEditSport, useToggleSport } from './useCatalog';

const Msg = ({ id, text }: { id: string; text: string | null }) => (
  <p id={id} role={text ? 'alert' : undefined} className="min-h-4 text-xs text-danger">
    {text ?? ''}
  </p>
);

function AddForm({ nameRef }: { nameRef: React.RefObject<HTMLInputElement | null> }) {
  const add = useAddSport();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const busy = useRef(false);
  const nErr = nameError(name);
  const sErr = slugError(slug);

  const submit = async () => {
    setTried(true);
    if (busy.current || nErr || sErr) return;
    busy.current = true;
    setError(null);
    try {
      const s = slug.trim();
      await add.mutateAsync({ name: normalizeName(name), ...(s ? { slug: s } : {}) });
      setName('');
      setSlug('');
      setTried(false);
    } catch (e) {
      setError(e);
    } finally {
      busy.current = false;
    }
  };

  return (
    <form
      aria-label="افزودن رشته"
      className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor="sp-name">نام رشته</Label>
        <Input id="sp-name" ref={nameRef} value={name} maxLength={80} aria-invalid={tried && nErr ? true : undefined} aria-describedby="sp-name-msg" onChange={(e) => setName(e.target.value)} />
        <Msg id="sp-name-msg" text={tried ? nErr : null} />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="sp-slug">شناسه لاتین (اختیاری)</Label>
        <Input id="sp-slug" dir="ltr" value={slug} maxLength={60} aria-invalid={tried && sErr ? true : undefined} aria-describedby="sp-slug-msg" onChange={(e) => setSlug(e.target.value)} />
        <Msg id="sp-slug-msg" text={tried ? sErr : null} />
      </div>
      <Button type="submit" className="sm:mt-6" disabled={add.isPending}>
        ثبت رشته
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-danger sm:col-span-3">
          {messageOf(error)}
        </p>
      ) : null}
    </form>
  );
}

function EditRow({ sport, onDone }: { sport: Sport; onDone: () => void }) {
  const edit = useEditSport();
  const [name, setName] = useState(sport.name);
  const [order, setOrder] = useState(String(sport.order));
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const busy = useRef(false);
  const nErr = nameError(name);
  const o = parseOrder(order);

  const submit = async () => {
    setTried(true);
    if (busy.current || nErr || o === null) return;
    const body: { name?: string; order?: number } = {};
    if (normalizeName(name) !== sport.name) body.name = normalizeName(name);
    if (o !== sport.order) body.order = o;
    if (Object.keys(body).length === 0) return onDone();
    busy.current = true;
    setError(null);
    try {
      await edit.mutateAsync({ id: sport.id, ...body });
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      busy.current = false;
    }
  };

  return (
    <tr className="border-t border-border">
      <td colSpan={5} className="px-4 py-2">
        <form
          aria-label={`ویرایش ${sport.name}`}
          noValidate
          className="grid gap-3 sm:grid-cols-[1fr_8rem_auto] sm:items-start"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor={`en-${sport.id}`}>نام</Label>
            <Input id={`en-${sport.id}`} value={name} maxLength={80} aria-invalid={tried && nErr ? true : undefined} aria-describedby={`en-${sport.id}-m`} onChange={(e) => setName(e.target.value)} />
            <Msg id={`en-${sport.id}-m`} text={tried ? nErr : null} />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`eo-${sport.id}`}>ترتیب</Label>
            <Input id={`eo-${sport.id}`} dir="ltr" inputMode="numeric" value={order} aria-invalid={tried && o === null ? true : undefined} aria-describedby={`eo-${sport.id}-m`} onChange={(e) => setOrder(e.target.value)} />
            <Msg id={`eo-${sport.id}-m`} text={tried && o === null ? ORDER_MSG : null} />
          </div>
          <div className="flex gap-2 sm:mt-6">
            <Button type="submit" size="sm" disabled={edit.isPending}>
              ذخیره
            </Button>
            <Button size="sm" variant="outline" onClick={onDone} disabled={edit.isPending}>
              انصراف
            </Button>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-danger sm:col-span-3">
              {messageOf(error)}
            </p>
          ) : null}
        </form>
      </td>
    </tr>
  );
}

export default function SportsPage() {
  const q = useAdminSports();
  const toggle = useToggleSport();
  const nameRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ sport: Sport; opener: HTMLElement | null } | null>(null);
  const [toggleError, setToggleError] = useState<unknown>(null);
  const toggling = useRef(new Set<string>());

  /** Synchronous per-sport guard: a double click sends one request. */
  const flip = async (s: Sport) => {
    if (toggling.current.has(s.id)) return;
    toggling.current.add(s.id);
    try {
      await toggle.mutateAsync({ id: s.id, active: !s.active });
    } finally {
      toggling.current.delete(s.id);
    }
  };

  if (q.error instanceof ApiError && q.error.status === 403) return <Forbidden />;

  let body;
  if (q.isError) body = <ErrorState onRetry={() => void q.refetch()} />;
  else if (q.isPending) body = <p role="status" className="text-sm text-foreground-secondary">در حال بارگذاری…</p>;
  else if (q.data.length === 0)
    body = <EmptyState title="هنوز رشته‌ای ثبت نشده است" actionLabel="افزودن رشته" onAction={() => nameRef.current?.focus()} />;
  else {
    const rows = [...q.data].sort((a, b) => a.order - b.order);
    body = (
      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full text-start text-sm">
          <thead className="bg-muted">
            <tr>
              {['نام', 'شناسه', 'ترتیب', 'فعال', 'عملیات'].map((h) => (
                <th key={h} scope="col" className="px-4 py-2 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.flatMap((s) => {
              const row = (
                <tr key={s.id} className="border-t border-border">
                  <td className="px-4 py-2">{s.name}</td>
                  <td className="px-4 py-2">
                    <Ltr latin>{s.slug}</Ltr>
                  </td>
                  <td className="px-4 py-2">
                    <Ltr>{String(s.order)}</Ltr>
                  </td>
                  <td className="px-4 py-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={s.active}
                      aria-label={`فعال بودن ${s.name}`}
                      disabled={toggle.isPending && toggle.variables?.id === s.id}
                      className={`inline-flex h-6 w-11 items-center rounded-full border border-input-border p-0.5 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 ${s.active ? 'justify-end bg-primary' : 'justify-start bg-muted'}`}
                      onClick={(e) => {
                        setToggleError(null);
                        if (s.active) setConfirm({ sport: s, opener: e.currentTarget });
                        else void flip(s).catch(setToggleError);
                      }}
                    >
                      <span className="size-4 rounded-full bg-surface shadow-sm" aria-hidden="true" />
                    </button>
                  </td>
                  <td className="px-4 py-2">
                    <Button size="sm" variant="outline" aria-label={`ویرایش ${s.name}`} onClick={() => setEditing(s.id)}>
                      ویرایش
                    </Button>
                  </td>
                </tr>
              );
              return editing === s.id ? [row, <EditRow key={`${s.id}-edit`} sport={s} onDone={() => setEditing(null)} />] : [row];
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-xl font-bold">رشته‌های ورزشی</h2>
      <CatalogTabs />
      <Card>
        <CardContent className="pt-6">
          <AddForm nameRef={nameRef} />
        </CardContent>
      </Card>
      {toggleError ? (
        <p role="alert" className="text-sm text-danger">
          {messageOf(toggleError)}
        </p>
      ) : null}
      {body}
      {confirm ? (
        <ReasonDialog
          title="غیرفعال‌سازی رشته"
          description={`رشتهٔ «${confirm.sport.name}» غیرفعال شود؟ کاربران دیگر نمی‌توانند آن را انتخاب کنند.`}
          reason="none"
          submitLabel="غیرفعال شود"
          opener={confirm.opener}
          onSubmit={() => flip(confirm.sport)}
          onClose={() => setConfirm(null)}
          afterSuccess={() => confirm.opener?.focus()}
        />
      ) : null}
    </div>
  );
}
