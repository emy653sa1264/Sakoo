import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { EmptyState, ErrorState, Forbidden, toJalali } from '@sakko/web-common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ReasonDialog } from '@/components/reason-dialog';
import { ApiError } from '@/api/errors';
import type { DocByUser, UserDocument } from '@/api/schemas';
import { DOC_STATUS_LABELS, DOC_TYPE_LABELS } from '@/features/users/model';
import { DocumentViewer } from './DocumentViewer';
import { DOC_STATUS_VARIANT, isReviewable } from './model';
import { useDocumentAction, useDocumentsByUser } from './useDocuments';

const LINK =
  'font-medium text-primary underline focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const typeLabel = (t: string) => DOC_TYPE_LABELS[t] ?? t;

/** The newest submitted document of a type; the one being reviewed wins when several exist. */
function pick(docs: readonly UserDocument[], type: string, currentId: string): UserDocument | undefined {
  const of = docs.filter((d) => d.type === type);
  return of.find((d) => d.id === currentId) ?? [...of].sort((a, b) => (b.uploadedAt ?? '').localeCompare(a.uploadedAt ?? ''))[0];
}

function ChecklistItem({ label, doc, userId, currentId }: { label: string; doc: UserDocument | undefined; userId: string; currentId: string }) {
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      {doc && doc.id !== currentId ? (
        <Link className={LINK} to={`/documents/${encodeURIComponent(userId)}/${encodeURIComponent(doc.id)}`}>
          {label}
        </Link>
      ) : (
        <span className={doc?.id === currentId ? 'font-bold' : 'font-medium'}>{label}</span>
      )}
      {doc ? (
        <Badge variant={DOC_STATUS_VARIANT[doc.status]}>{DOC_STATUS_LABELS[doc.status]}</Badge>
      ) : (
        <Badge variant="danger">ارسال نشده</Badge>
      )}
      {doc?.id === currentId ? <span className="text-xs text-muted-foreground">(در حال بررسی)</span> : null}
      {doc?.rejectReason ? <span className="text-foreground-secondary">دلیل رد: {doc.rejectReason}</span> : null}
    </li>
  );
}

function Checklist({ data, userId, currentId }: { data: DocByUser; userId: string; currentId: string }) {
  const extra = data.documents.filter((d) => !data.required.includes(d.type));
  return (
    <Card>
      <CardHeader>
        <CardTitle>مدارک الزامی کاربر</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul aria-label="مدارک الزامی" className="flex flex-col gap-2">
          {data.required.map((t) => (
            <ChecklistItem key={t} label={typeLabel(t)} doc={pick(data.documents, t, currentId)} userId={userId} currentId={currentId} />
          ))}
        </ul>
        {extra.length > 0 ? (
          <ul aria-label="سایر مدارک" className="flex flex-col gap-2">
            {extra.map((d) => (
              <ChecklistItem key={d.id} label={typeLabel(d.type)} doc={d} userId={userId} currentId={currentId} />
            ))}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}

type Pending = { kind: 'approve' | 'reject'; opener: HTMLElement } | null;

function ActionDialog({ pending, userId, doc, onClose, afterSuccess }: { pending: NonNullable<Pending>; userId: string; doc: UserDocument; onClose: () => void; afterSuccess: () => void }) {
  const mutation = useDocumentAction(userId, doc.id, pending.kind);
  const reject = pending.kind === 'reject';
  return (
    <ReasonDialog
      title={reject ? 'رد مدرک' : 'تأیید مدرک'}
      description={
        reject
          ? `دلیل رد «${typeLabel(doc.type)}» را بنویسید. این دلیل برای کاربر نمایش داده می‌شود.`
          : `آیا از تأیید «${typeLabel(doc.type)}» مطمئن هستید؟`
      }
      reason={reject ? 'required' : 'none'}
      opener={pending.opener}
      onSubmit={(reason) => mutation.mutateAsync({ reason })}
      onClose={onClose}
      afterSuccess={afterSuccess}
    />
  );
}

function Review({ data, userId, doc }: { data: DocByUser; userId: string; doc: UserDocument }) {
  const [pending, setPending] = useState<Pending>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 ref={heading} tabIndex={-1} className="text-xl font-bold">
          {typeLabel(doc.type)}
        </h2>
        <Badge variant={DOC_STATUS_VARIANT[doc.status]}>{DOC_STATUS_LABELS[doc.status]}</Badge>
        {doc.uploadedAt ? <bdi dir="ltr">{toJalali(new Date(doc.uploadedAt))}</bdi> : null}
      </div>
      {doc.rejectReason ? <p className="text-sm text-foreground-secondary">دلیل رد: {doc.rejectReason}</p> : null}
      <Link to={`/users/${encodeURIComponent(userId)}`} className={`${LINK} w-fit text-sm`}>
        مشاهدهٔ پروندهٔ کاربر
      </Link>

      <Card>
        <CardHeader>
          <CardTitle>مدرک</CardTitle>
        </CardHeader>
        <CardContent>
          {/* keyed by document: switching documents drops any signed URL */}
          <DocumentViewer key={doc.id} docId={doc.id} mime={doc.mime} />
        </CardContent>
      </Card>

      {isReviewable(doc.status) ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={(e) => setPending({ kind: 'approve', opener: e.currentTarget })}>تأیید مدرک</Button>
          <Button variant="outline" onClick={(e) => setPending({ kind: 'reject', opener: e.currentTarget })}>
            رد مدرک
          </Button>
        </div>
      ) : null}

      <Checklist data={data} userId={userId} currentId={doc.id} />

      {pending ? (
        <ActionDialog pending={pending} userId={userId} doc={doc} onClose={() => setPending(null)} afterSuccess={() => heading.current?.focus()} />
      ) : null}
    </div>
  );
}

export default function DocumentReviewPage() {
  const { userId = '', docId = '' } = useParams();
  const q = useDocumentsByUser(userId);
  const doc = q.data?.documents.find((d) => d.id === docId);
  return (
    <div className="flex flex-col gap-4">
      <Link to="/documents" className={`${LINK} w-fit text-sm`}>
        بازگشت به صف بررسی
      </Link>
      {q.isPending ? (
        <p role="status" className="text-sm text-foreground-secondary">
          در حال بارگذاری…
        </p>
      ) : q.isError ? (
        q.error instanceof ApiError && q.error.status === 403 ? (
          <Forbidden />
        ) : q.error instanceof ApiError && q.error.status === 404 ? (
          <EmptyState title="مدرک یافت نشد" />
        ) : (
          <ErrorState onRetry={() => void q.refetch()} />
        )
      ) : !doc ? (
        <EmptyState title="مدرک یافت نشد" />
      ) : (
        <Review data={q.data} userId={userId} doc={doc} />
      )}
    </div>
  );
}
