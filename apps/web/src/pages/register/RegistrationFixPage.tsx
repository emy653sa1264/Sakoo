import { ItemFileField, type ApplicationItemKey } from '@seko/shared';
import { useQueryClient } from '@tanstack/react-query';
import { FileText, Info } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { AuthShell } from '@/components/auth/AuthShell';
import { Field, FormAlert } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { FileDrop, FilePreviewRow } from '@/components/common/FileDrop';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { faNum } from '@/lib/format';
import { qk, useMyApplications, useMyIdentity, type ApplicationDto, type ApplicationItemDto } from '@/lib/queries';
import {
  DOCS,
  emptyDraft,
  infoFieldsOf,
  OPTIONAL_FIELDS,
  ITEM_LABEL,
  MAX_UPLOAD_BYTES,
  NATIONAL_ID_ERRORS,
  validateFields,
  type Draft,
  type FileField,
  type FileMeta,
  type TextField,
} from '@/lib/registration';
import { cn } from '@/lib/utils';
import { InfoFields } from './InfoFields';

const ITEM_BADGE = { ok: 'approved', rejected: 'rejected', pending: 'pending' } as const;

/** Fields an item covers: its file field, or every non-file field for `personal`. */
function fieldsOf(app: ApplicationDto, key: ApplicationItemKey, draft: Draft): string[] {
  const file = ItemFileField[key];
  if (file) return [file];
  return app.role === 'student' ? [...infoFieldsOf('student', draft), 'coachCode'] : infoFieldsOf(app.role, draft);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');

function heading(rejected: ApplicationItemDto[]): string {
  if (rejected.length === 1) return rejected[0].key === 'personal' ? 'فقط اطلاعات فردی باید اصلاح شود' : 'فقط یک مدرک باید اصلاح شود';
  return `${faNum(rejected.length)} مورد باید اصلاح شود`;
}

function FixForm({ app }: { app: ApplicationDto }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { refreshMe } = useAuth();
  const original = { ...emptyDraft(app.role), ...(app.data as Partial<Draft>) } as Draft;
  const [draft, setDraft] = useState<Draft>(original);
  const [files, setFiles] = useState<Partial<Record<FileField, FileMeta>>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const identity = useMyIdentity().data;
  const identityLocked = !!identity?.locked;

  // Applications from before the birth date was asked: it has to be added, whatever else is being fixed.
  const noBirthDate = app.role === 'student' && !original.birthDate;
  const isOpen = (i: ApplicationItemDto) => i.status === 'rejected' || (noBirthDate && i.key === 'personal');
  const rejected = app.items.filter(isOpen);
  const ordered = [...rejected, ...app.items.filter((i) => !isOpen(i))];
  const values = draft as unknown as Record<string, unknown>;
  const base = original as unknown as Record<string, unknown>;
  const editable = rejected.flatMap((i) => fieldsOf(app, i.key, draft));
  const changed = editable.filter((f) => !same(values[f], base[f]));
  const ready = rejected.every((i) => fieldsOf(app, i.key, draft).some((f) => changed.includes(f) && !!values[f]));

  const update = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors((e) => {
      const n = { ...e };
      for (const k of Object.keys(patch)) delete n[k];
      return n;
    });
  };

  async function submit() {
    const personal = rejected.some((i) => i.key === 'personal');
    const errs = personal ? validateFields(app.role, fieldsOf(app, 'personal', draft).map((name) => ({ name, optional: OPTIONAL_FIELDS.has(name as TextField) })), draft) : {};
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setServerError('');
    try {
      await api(`/registrations/${encodeURIComponent(app.id)}`, {
        method: 'PATCH',
        body: Object.fromEntries(changed.map((f) => [f, values[f]])),
      });
      await queryClient.invalidateQueries({ queryKey: qk.myApplications });
      await refreshMe();
      navigate('/register/status', { replace: true });
    } catch (e) {
      if (e instanceof ApiError && NATIONAL_ID_ERRORS.has(e.code)) setErrors({ nationalId: e.message });
      else setServerError(e instanceof ApiError ? e.message : 'ارسال انجام نشد. دوباره تلاش کنید.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="وضعیت ثبت‌نام"
      onBack={() => navigate('/register/status')}
      actions={
        <Button className="w-full" disabled={!ready || busy} onClick={() => void submit()}>
          {busy ? 'در حال ارسال…' : 'ارسال دوباره'}
        </Button>
      }
    >
      <div className="space-y-4 pt-2">
        <StatusBadge status="correction_required" />
        <div>
          <h2 className="text-[22px] font-extrabold text-ink">{heading(rejected)}</h2>
          <p className="mt-2 text-sm text-ink-2">بقیهٔ اطلاعات تأیید شده و نیازی به تکرار نیست.</p>
        </div>
        {app.adminMessage && (
          <div className="rounded-card bg-primary-50 p-4">
            <p className="text-sm font-bold text-primary">پیام کارشناس سکو</p>
            <p className="mt-1.5 text-sm leading-7 text-ink">{app.adminMessage}</p>
          </div>
        )}

        {ordered.map((item) => {
          const titleId = `item-${item.key}`;
          const isRejected = isOpen(item);
          const fileField = ItemFileField[item.key] as FileField | undefined;
          const spec = fileField ? DOCS[app.role].find((d) => d.field === fileField) : undefined;
          const replaced = fileField && !same(values[fileField], base[fileField]) && values[fileField];
          return (
            <section
              key={item.key}
              aria-labelledby={titleId}
              className={cn('rounded-card border bg-white p-4', isRejected ? 'border-danger/50' : 'border-line')}
            >
              <div className="flex items-center justify-between gap-3">
                <h3 id={titleId} className="font-bold text-ink">
                  {ITEM_LABEL[item.key]}
                </h3>
                <StatusBadge status={ITEM_BADGE[item.status]} />
              </div>
              {isRejected && item.note && <p className="mt-2 text-sm text-danger">{item.note}</p>}
              {item.status !== 'rejected' && isRejected && <p className="mt-2 text-sm text-ink-2">تاریخ تولد را هم وارد کنید؛ برای ثبت‌نام هنرجو لازم است.</p>}
              {isRejected && fileField && (
                <div className="mt-3">
                  {replaced ? (
                    <FilePreviewRow
                      name={files[fileField]?.name ?? 'فایل جدید'}
                      size={files[fileField]?.size}
                      phase="done"
                      pct={100}
                      onClear={() => update({ [fileField]: base[fileField] } as Partial<Draft>)}
                    />
                  ) : (
                    <FileDrop
                      kind={spec?.kind ?? 'document'}
                      accept={spec?.accept}
                      title="بارگذاری نسخهٔ جدید"
                      hint={spec?.hint}
                      maxBytes={MAX_UPLOAD_BYTES}
                      onUploaded={(f) => {
                        setFiles((m) => ({ ...m, [fileField]: { name: f.originalName, size: f.size } }));
                        update({ [fileField]: f.id } as Partial<Draft>);
                      }}
                    />
                  )}
                </div>
              )}
              {isRejected && item.key === 'personal' && (
                <div className="mt-4 space-y-5">
                  <InfoFields role={app.role} draft={draft} errors={errors} onChange={update} identityLocked={identityLocked} birthDateLocked={!!identity?.birthDate} />
                  {app.role === 'student' && (
                    <Field label="کد مربی" required error={errors.coachCode}>
                      {(p) => (
                        <Input
                          {...p}
                          inputMode="numeric"
                          dir="ltr"
                          maxLength={4}
                          className="text-end"
                          value={faNum(draft.coachCode)}
                          onChange={(e) => update({ coachCode: e.target.value })}
                        />
                      )}
                    </Field>
                  )}
                </div>
              )}
            </section>
          );
        })}

        <FormAlert>{serverError}</FormAlert>
        <p className="flex items-start gap-2 text-[13px] leading-6 text-ink-2">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          پس از ارسال، درخواست دوباره در صف بررسی قرار می‌گیرد. موارد تأییدشده‌ای که تغییر نکنند تأیید باقی می‌مانند.
        </p>
      </div>
    </AuthShell>
  );
}

/** `/register/fix/:id` (board 03 «درخواست اصلاح»): only the rejected parts open for editing. */
export function RegistrationFixPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, isLoading, isError, error } = useMyApplications();
  const app = data?.find((a) => a.id === id);

  if (app && app.status === 'correction_required') return <FixForm key={app.id} app={app} />;

  return (
    <AuthShell title="وضعیت ثبت‌نام" onBack={() => navigate('/register/status')}>
      <div className="pt-2">
        {isLoading ? (
          <Skeleton className="h-80 rounded-card" />
        ) : isError ? (
          <FormAlert>{error.message}</FormAlert>
        ) : (
          <EmptyState
            icon={FileText}
            title={app ? 'این درخواست فعلاً نیازی به اصلاح ندارد.' : 'درخواست پیدا نشد.'}
            action={
              <Button asChild variant="outline">
                <Link to="/register/status">مشاهدهٔ وضعیت درخواست‌ها</Link>
              </Button>
            }
          />
        )}
      </div>
    </AuthShell>
  );
}
