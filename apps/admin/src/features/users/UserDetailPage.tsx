import { useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { EmptyState, ErrorState, Forbidden, toJalali } from '@sakko/web-common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Ltr } from '@/components/ltr';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiError } from '@/api/errors';
import type { UserDetail } from '@/api/schemas';
import { useAuth } from '@/features/auth/useAuth';
import { StatusDialog } from './StatusDialog';
import {
  DOC_STATUS_LABELS,
  DOC_TYPE_LABELS,
  GENDER_LABELS,
  PROFILE_DATE_KEYS,
  PROFILE_LABELS,
  STATUS_LABELS,
  STATUS_VARIANT,
  actionsFor,
  roleLabel,
  type StatusAction,
} from './model';
import { useUserDetail } from './useUsers';

const date = (iso: string) => <bdi dir="ltr">{toJalali(new Date(iso))}</bdi>;

/** Copies the exact (Latin) string; announces the result for screen readers. */
function CopyButton({ label, value }: { label: string; value: string }) {
  const [state, setState] = useState<'' | 'ok' | 'fail'>('');
  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else {
        const ta = document.createElement('textarea');
        ta.value = value;
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand?.('copy');
        ta.remove();
        if (!ok) throw new Error('copy failed');
      }
      setState('ok');
    } catch {
      setState('fail');
    }
  };
  return (
    <span className="inline-flex items-center gap-2">
      <Button variant="ghost" size="sm" aria-label={`کپی ${label}`} onClick={() => void copy()}>
        کپی
      </Button>
      <span role="status" className="text-xs text-foreground-secondary">
        {state === 'ok' ? 'کپی شد' : state === 'fail' ? 'کپی نشد' : ''}
      </span>
    </span>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

/** Unknown / non-primitive values are rendered as plain text (React-escaped), never as markup. */
function profileValue(key: string, v: unknown): ReactNode {
  if (typeof v === 'string' && PROFILE_DATE_KEYS.has(key) && !Number.isNaN(Date.parse(v))) return date(v);
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (v === null || v === undefined) return '—';
  return JSON.stringify(v);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Detail({ u }: { u: UserDetail }) {
  const { user } = useAuth();
  const [action, setAction] = useState<{ action: StatusAction; opener: HTMLElement } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const actions = user ? actionsFor(u.status, user.role) : [];
  const profileEntries = Object.entries(u.profile);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 ref={heading} tabIndex={-1} className="text-xl font-bold">
          {u.firstName} {u.lastName}
        </h2>
        <Badge variant={STATUS_VARIANT[u.status]}>{STATUS_LABELS[u.status]}</Badge>
      </div>
      {u.statusReason ? <p className="text-sm text-foreground-secondary">دلیل وضعیت: {u.statusReason}</p> : null}

      <Section title="اطلاعات کاربر">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="نقش">{roleLabel(u.role)}</Field>
          <Field label="کد ملی">
            <Ltr latin>{u.nationalId}</Ltr> <CopyButton label="کد ملی" value={u.nationalId} />
          </Field>
          <Field label="موبایل">
            <Ltr latin>{u.mobile}</Ltr> <CopyButton label="موبایل" value={u.mobile} />
          </Field>
          <Field label="تاریخ تولد">{date(u.birthDate)}</Field>
          <Field label="جنسیت">{GENDER_LABELS[u.gender] ?? u.gender}</Field>
          <Field label="استان">{u.province.name}</Field>
          <Field label="شهر">{u.city.name}</Field>
          <Field label="رشته">{u.sport.name}</Field>
          <Field label="تاریخ ثبت‌نام">{date(u.createdAt)}</Field>
          {u.lastLoginAt ? <Field label="آخرین ورود">{date(u.lastLoginAt)}</Field> : null}
        </dl>
      </Section>

      {profileEntries.length > 0 ? (
        <Section title="اطلاعات تکمیلی نقش">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {profileEntries.map(([k, v]) => (
              <Field key={k} label={PROFILE_LABELS[k] ?? k}>
                {profileValue(k, v)}
              </Field>
            ))}
          </dl>
        </Section>
      ) : null}

      <Section title="مدارک">
        {u.documents.length === 0 ? (
          <p className="text-sm text-foreground-secondary">مدرکی ثبت نشده است.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {u.documents.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">{DOC_TYPE_LABELS[d.type] ?? d.type}</span>
                <Badge variant={d.status === 'approved' ? 'success' : d.status.startsWith('rejected') ? 'danger' : 'muted'}>
                  {DOC_STATUS_LABELS[d.status] ?? d.status}
                </Badge>
                {d.rejectReason ? <span className="text-foreground-secondary">دلیل رد: {d.rejectReason}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="تاریخچهٔ وضعیت">
        {u.statusHistory.length === 0 ? (
          <p className="text-sm text-foreground-secondary">تغییری ثبت نشده است.</p>
        ) : (
          <ol className="flex flex-col gap-3 border-s-2 border-border ps-4">
            {u.statusHistory.map((h, i) => (
              <li key={i} className="flex flex-col gap-1 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={STATUS_VARIANT[h.from]}>{STATUS_LABELS[h.from]}</Badge>
                  <span aria-hidden="true">←</span>
                  <span className="sr-only">به</span>
                  <Badge variant={STATUS_VARIANT[h.to]}>{STATUS_LABELS[h.to]}</Badge>
                  {date(h.createdAt)}
                </div>
                <span className="text-foreground-secondary">توسط: {h.actorName ?? 'سامانه'}</span>
                {h.reason ? <span className="text-foreground-secondary">دلیل: {h.reason}</span> : null}
              </li>
            ))}
          </ol>
        )}
      </Section>

      {actions.length > 0 ? (
        <Section title="عملیات">
          <div className="flex flex-wrap gap-2">
            {actions.map((a) => (
              <Button key={a.key} variant={a.danger ? 'outline' : 'default'} onClick={(e) => setAction({ action: a, opener: e.currentTarget })}>
                {a.label}
              </Button>
            ))}
          </div>
        </Section>
      ) : null}

      {action ? (
        <StatusDialog
          action={action.action}
          opener={action.opener}
          userId={u.id}
          onClose={() => setAction(null)}
          afterSuccess={() => heading.current?.focus()}
        />
      ) : null}
    </div>
  );
}

export default function UserDetailPage() {
  const { id = '' } = useParams();
  const q = useUserDetail(id);
  return (
    <div className="flex flex-col gap-4">
      <Link
        to="/users"
        className="w-fit text-sm font-medium text-primary underline focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        بازگشت به فهرست کاربران
      </Link>
      {q.isPending ? (
        <p role="status" className="text-sm text-foreground-secondary">
          در حال بارگذاری…
        </p>
      ) : q.isError ? (
        q.error instanceof ApiError && q.error.status === 403 ? (
          <Forbidden />
        ) : q.error instanceof ApiError && q.error.status === 404 ? (
          <EmptyState title="کاربر یافت نشد" />
        ) : (
          <ErrorState onRetry={() => void q.refetch()} />
        )
      ) : (
        <Detail u={q.data} />
      )}
    </div>
  );
}
