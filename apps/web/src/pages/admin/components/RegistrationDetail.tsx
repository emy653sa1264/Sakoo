import { formatJalali, isMinor, isValidIranNationalId, ItemFileField, type ApplicationItemKey } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, FileText, Loader2, RotateCw, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  adminKeys,
  approveRegistration,
  fetchRegistration,
  rejectRegistration,
  requestCorrection,
} from '@/features/admin/api';
import { APPLY_LABEL, CHECK_LABEL, DOC_LABEL, ROW_STATUS_LABEL, STATUS_LONG } from '@/features/admin/labels';
import type { RegistrationDetail } from '@/features/admin/types';
import { useFileBlob } from '@/features/admin/useFileBlob';
import { faDate, faNum, faTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { DocumentViewer, type ViewerDoc } from './DocumentViewer';
import { Initials } from './RegistrationQueue';

export interface RegistrationDetailPanelProps {
  id: string;
  onClose: () => void;
  /** Called after a successful decision (the page moves on to the next application). */
  onDecided: (id: string) => void;
}

type Mark = 'ok' | 'flagged';
const REASON_MSG = 'دلیل را حداقل در ۱۰ کاراکتر بنویسید.';
const ITEMS_MSG = 'حداقل یک بخش را برای اصلاح انتخاب کنید.';
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-ink-2">{label}</dt>
      <dd className="mt-1 text-sm font-bold break-words text-ink">{children}</dd>
    </div>
  );
}

function Photo({ fileId, id, name }: { fileId?: string; id: string; name: string }) {
  const { url } = useFileBlob(fileId);
  const [broken, setBroken] = useState(false);
  if (!url || broken) return <Initials id={id} name={name} className="size-16 rounded-control text-xl" />;
  return (
    <img
      src={url}
      alt={`عکس ${name}`}
      onError={() => setBroken(true)}
      className="size-16 shrink-0 overflow-hidden rounded-control bg-surface object-cover"
    />
  );
}

function docsOf(d: RegistrationDetail): ViewerDoc[] {
  const out: ViewerDoc[] = [];
  for (const [key, field] of Object.entries(ItemFileField) as [ApplicationItemKey, string][]) {
    const file = d.files.find((f) => f.id === d.data[field]);
    if (file) out.push({ key, file });
  }
  // Documents first (board 06 opens on the certificate); the photo is also shown in the header.
  return [...out.filter((x) => x.key !== 'photo'), ...out.filter((x) => x.key === 'photo')];
}

const RELATION: Record<string, string> = { father: 'پدر', mother: 'مادر' };

function Fields({ d }: { d: RegistrationDetail }) {
  const nid = str(d.data.nationalId);
  const birth = str(d.data.birthDate);
  const valid = nid ? isValidIranNationalId(nid) : false;
  const place = [d.provinceName, d.cityName].filter(Boolean).join('، ');
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
      {nid && <Field label="کد ملی">{faNum(nid)}</Field>}
      {d.disciplineNames.length > 0 && <Field label="رشته">{d.disciplineNames.join('، ')}</Field>}
      {place && <Field label="استان و شهر">{place}</Field>}
      {nid && (
        <Field label="استعلام کد ملی">
          <span className={cn('inline-flex items-center gap-1', valid ? 'text-success' : 'text-danger')}>
            {valid ? 'معتبر' : 'نامعتبر'}
            {valid ? <Check className="size-4" aria-hidden="true" /> : <X className="size-4" aria-hidden="true" />}
          </span>
        </Field>
      )}
      {birth && (
        <Field label="تاریخ تولد">
          {faNum(formatJalali(birth))}
          {isMinor(birth) && <span className="ms-1 text-warning">(زیر ۱۸ سال)</span>}
        </Field>
      )}
      {str(d.data.guardianMobile) && (
        <Field label="موبایل پدر یا مادر">
          <span dir="ltr">{faNum(String(d.data.guardianMobile))}</span>
        </Field>
      )}
      {d.mobile && (
        <Field label="موبایل">
          <span dir="ltr">{faNum(d.mobile)}</span>
        </Field>
      )}
      <Field label="کد پیگیری">{faNum(d.trackingCode)}</Field>
      {str(d.data.organizationName) && <Field label="نام سازمان">{str(d.data.organizationName)}</Field>}
      {str(d.data.position) && <Field label="سمت">{str(d.data.position)}</Field>}
      {str(d.data.storeName) && <Field label="نام فروشگاه">{str(d.data.storeName)}</Field>}
      {str(d.data.storeDescription) && <Field label="معرفی فروشگاه">{str(d.data.storeDescription)}</Field>}
      {str(d.data.relation) && <Field label="نسبت">{RELATION[String(d.data.relation)] ?? String(d.data.relation)}</Field>}
      {str(d.data.studentName) && <Field label="نام هنرجو">{str(d.data.studentName)}</Field>}
      {str(d.data.coachCode) && <Field label="کد مربی">{faNum(String(d.data.coachCode))}</Field>}
    </dl>
  );
}

function MarkButton({ on, kind, label, onClick }: { on: boolean; kind: Mark; label: string; onClick: () => void }) {
  const Icon = kind === 'ok' ? Check : X;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${kind === 'ok' ? 'درست است' : 'نیاز به اصلاح'}: ${label}`}
      onClick={onClick}
      className={cn(
        'grid size-6 shrink-0 place-items-center rounded-[6px] border-[1.5px] transition-colors',
        kind === 'ok'
          ? on
            ? 'border-success bg-success text-white'
            : 'border-line text-ink-2/40 hover:border-success hover:text-success'
          : on
            ? 'border-danger bg-danger-50 text-danger'
            : 'border-line text-ink-2/40 hover:border-danger hover:text-danger',
      )}
    >
      <Icon className="size-3.5" strokeWidth={3} aria-hidden="true" />
    </button>
  );
}

/** Pending application: checklist, message, and the three decisions (board 06). */
function ReviewForm({ d, onDecided }: { d: RegistrationDetail; onDecided: (id: string) => void }) {
  const qc = useQueryClient();
  const [marks, setMarks] = useState<Partial<Record<ApplicationItemKey, Mark>>>({});
  const [notes, setNotes] = useState<Partial<Record<ApplicationItemKey, string>>>({});
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState<string>();

  const keys = d.items.map((i) => i.key);
  const flagged = keys.filter((k) => marks[k] === 'flagged');
  const allOk = keys.length > 0 && keys.every((k) => marks[k] === 'ok');
  const toggle = (k: ApplicationItemKey, m: Mark) => {
    setProblem(undefined);
    setMarks((s) => ({ ...s, [k]: s[k] === m ? undefined : m }));
  };

  const decision = useMutation({
    mutationFn: (kind: 'approve' | 'reject' | 'correction') =>
      kind === 'approve'
        ? approveRegistration(d.id)
        : kind === 'reject'
          ? rejectRegistration(d.id, message.trim())
          : requestCorrection(
              d.id,
              message.trim(),
              flagged.map((key) => (notes[key]?.trim() ? { key, note: notes[key]!.trim() } : { key })),
            ),
    onSuccess: (_r, kind) => {
      toast.success(kind === 'approve' ? 'درخواست تأیید شد.' : kind === 'reject' ? 'درخواست رد شد.' : 'درخواست اصلاح ارسال شد.');
      qc.invalidateQueries({ queryKey: adminKeys.registrations() });
      onDecided(d.id);
    },
    onError: () => qc.invalidateQueries({ queryKey: adminKeys.registrations() }),
  });

  const submit = (kind: 'approve' | 'reject' | 'correction') => {
    if (kind !== 'approve' && message.trim().length < 10) return setProblem(REASON_MSG);
    if (kind === 'correction' && flagged.length === 0) return setProblem(ITEMS_MSG);
    setProblem(undefined);
    decision.mutate(kind);
  };
  const busy = decision.isPending ? decision.variables : undefined;

  return (
    <>
      <div className="px-5 pt-5 sm:px-6">
        <h3 className="text-sm font-extrabold text-ink">چک‌لیست بررسی</h3>
        <ul role="group" aria-label="چک‌لیست بررسی" className="mt-3 space-y-2.5">
          {d.items.map(({ key }) => (
            <li key={key}>
              <div className="flex items-center gap-2.5">
                <MarkButton kind="ok" on={marks[key] === 'ok'} label={CHECK_LABEL[key]} onClick={() => toggle(key, 'ok')} />
                <MarkButton kind="flagged" on={marks[key] === 'flagged'} label={CHECK_LABEL[key]} onClick={() => toggle(key, 'flagged')} />
                <span className={cn('text-sm', marks[key] === 'flagged' ? 'text-danger' : 'text-ink')}>{CHECK_LABEL[key]}</span>
              </div>
              {marks[key] === 'flagged' && (
                <input
                  aria-label={`توضیح برای ${DOC_LABEL[key]}`}
                  placeholder="توضیح کوتاه برای این بخش (اختیاری)"
                  maxLength={300}
                  value={notes[key] ?? ''}
                  onChange={(e) => setNotes((s) => ({ ...s, [key]: e.target.value }))}
                  className="mt-2 ms-[68px] h-10 w-[calc(100%-68px)] rounded-control border border-line bg-white px-3 text-sm outline-none focus:border-primary focus:ring-3 focus:ring-primary/20"
                />
              )}
            </li>
          ))}
        </ul>
        {!allOk && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface px-3 py-2">
            <p className="text-caption text-ink-2">برای فعال شدن «تأیید»، همهٔ موارد چک‌لیست باید «درست» علامت بخورند.</p>
            <button
              type="button"
              onClick={() => (setProblem(undefined), setMarks(Object.fromEntries(keys.map((k) => [k, 'ok' as Mark]))))}
              className="text-caption font-bold text-primary hover:underline"
            >
              همه درست است
            </button>
          </div>
        )}

        <label htmlFor={`msg-${d.id}`} className="mt-5 block text-sm font-extrabold text-ink">
          پیام به متقاضی
        </label>
        <Textarea
          id={`msg-${d.id}`}
          value={message}
          maxLength={1000}
          onChange={(e) => {
            setMessage(e.target.value);
            if (problem === REASON_MSG && e.target.value.trim().length >= 10) setProblem(undefined);
          }}
          placeholder="برای رد یا درخواست اصلاح، دلیل را دقیق بنویسید (حداقل ۱۰ کاراکتر)."
          aria-invalid={problem === REASON_MSG || undefined}
          aria-describedby={problem ? `msg-err-${d.id}` : undefined}
          className="mt-2 min-h-[96px] rounded-control border-line text-sm leading-7 focus-visible:border-primary"
        />
        {problem && (
          <p id={`msg-err-${d.id}`} className="mt-2 text-caption font-medium text-danger">
            {problem}
          </p>
        )}
        {decision.error && (
          <p role="alert" className="mt-3 rounded-control bg-danger-50 px-3 py-2 text-sm text-danger">
            {decision.error.message}
          </p>
        )}
      </div>

      <div className="mt-5 grid grid-cols-[1fr_1.2fr_1fr] gap-2.5 border-t border-line bg-surface/60 px-5 py-4 sm:px-6">
        <Button variant="outline" className="text-danger hover:text-danger" disabled={decision.isPending} onClick={() => submit('reject')}>
          {busy === 'reject' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <X aria-hidden="true" />}
          رد
        </Button>
        <Button disabled={decision.isPending} onClick={() => submit('correction')}>
          {busy === 'correction' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <FileText aria-hidden="true" />}
          درخواست اصلاح
        </Button>
        <Button
          variant="outline"
          className="text-success hover:text-success"
          disabled={!allOk || decision.isPending}
          title={allOk ? undefined : 'برای تأیید، همهٔ موارد چک‌لیست را درست علامت بزنید.'}
          onClick={() => submit('approve')}
        >
          {busy === 'approve' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
          تأیید
        </Button>
      </div>
    </>
  );
}

/** Decided application: outcome, message and per-item result (read-only). */
function DecisionSummary({ d }: { d: RegistrationDetail }) {
  return (
    <div className="space-y-4 px-5 py-5 sm:px-6">
      <div className="rounded-control bg-surface px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <StatusBadge status={d.status} label={STATUS_LONG[d.status]} />
          {d.decidedAt && <span className="text-caption text-ink-2">{faDate(d.decidedAt)}، {faTime(d.decidedAt)}</span>}
        </div>
        {d.adminMessage && <p className="mt-3 text-sm leading-7 text-ink">{d.adminMessage}</p>}
      </div>
      <ul aria-label="نتیجهٔ بررسی" className="space-y-2.5">
        {d.items.map((it) => (
          <li key={it.key} className="flex items-start gap-2.5 text-sm">
            <span
              className={cn(
                'mt-0.5 grid size-5 shrink-0 place-items-center rounded-[5px]',
                it.status === 'ok' ? 'bg-success text-white' : it.status === 'rejected' ? 'bg-danger-50 text-danger' : 'bg-surface text-ink-2',
              )}
              aria-hidden="true"
            >
              {it.status === 'ok' ? <Check className="size-3" strokeWidth={3} /> : it.status === 'rejected' ? <X className="size-3" strokeWidth={3} /> : null}
            </span>
            <span>
              <span className="text-ink">{CHECK_LABEL[it.key]}</span>
              {it.note && <span className="mt-0.5 block text-caption text-danger">{it.note}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Application file (board 06 drawer): header, identity fields, documents, checklist, decision. */
export function RegistrationDetailPanel({ id, onClose, onDecided }: RegistrationDetailPanelProps) {
  const q = useQuery({ queryKey: adminKeys.detail(id), queryFn: () => fetchRegistration(id) });
  const d = q.data;

  if (q.isLoading)
    return (
      <div className="rounded-card bg-white p-6" aria-busy="true" aria-label="در حال بارگذاری پرونده">
        <div className="flex gap-4">
          <Skeleton className="size-16 rounded-control" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-56" />
          </div>
        </div>
        <Skeleton className="mt-6 aspect-[4/3] w-full rounded-card" />
      </div>
    );

  if (!d)
    return (
      <div className="rounded-card bg-white p-6 text-center">
        <p className="text-sm text-danger">{q.error?.message ?? 'پرونده یافت نشد.'}</p>
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="outline" size="sm" onClick={() => q.refetch()}>
            <RotateCw aria-hidden="true" />
            تلاش دوباره
          </Button>
          <Button variant="ghost" size="sm" onClick={onClose}>
            بستن
          </Button>
        </div>
      </div>
    );

  const name = [str(d.data.firstName), str(d.data.lastName)].filter(Boolean).join(' ');
  const docs = docsOf(d);

  return (
    <article className="overflow-hidden rounded-card bg-white xl:border xl:border-line/70 xl:shadow-card" aria-labelledby={`reg-${d.id}`}>
      <header className="flex items-start gap-4 border-b border-line px-5 py-5 sm:px-6">
        <Photo fileId={str(d.data.photoFileId)} id={d.id} name={name} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id={`reg-${d.id}`} className="text-lg font-extrabold text-ink">
              {name}
            </h2>
            <StatusBadge status={d.status} label={ROW_STATUS_LABEL[d.status]} />
          </div>
          <p className="mt-1.5 text-caption text-ink-2">
            {APPLY_LABEL[d.role]} · ارسال {faDate(d.submittedAt)}، {faTime(d.submittedAt)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="بستن پرونده"
          className="-me-2 -mt-1 grid size-10 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface hover:text-ink"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </header>

      <div className="space-y-5 px-5 pt-5 sm:px-6">
        <Fields d={d} />
        <DocumentViewer key={d.id} docs={docs} />
      </div>

      {d.status === 'pending' ? <ReviewForm key={d.id} d={d} onDecided={onDecided} /> : <DecisionSummary d={d} />}
    </article>
  );
}
