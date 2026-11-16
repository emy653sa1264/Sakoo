import { normalizeCertificateCode } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, BadgeCheck, Ban, Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Field, FormAlert } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { clubKeys, fetchAdminMemberships, issueCertificate, revokeCertificate } from '@/features/clubs/api';
import type { Membership } from '@/features/clubs/types';
import { faDate } from '@/lib/format';
import { Initials } from '../components/RegistrationQueue';

function IssueRow({ m }: { m: Membership }) {
  const qc = useQueryClient();
  const [code, setCode] = useState<string>();
  const issue = useMutation({
    mutationFn: () => issueCertificate(m.id),
    onSuccess: (c) => {
      setCode(c.code);
      toast.success(`گواهی ${c.code} صادر شد.`);
      void qc.invalidateQueries({ queryKey: clubKeys.admin });
    },
  });
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
      <Initials id={m.id} name={m.holderName} />
      <span className="min-w-[140px] flex-1">
        <span className="block font-bold text-ink">{m.holderName}</span>
        <span className="mt-0.5 block text-[13px] text-ink-2">
          {`${m.clubTitle} · ${m.disciplineName}${m.review?.at ? ` · تأیید ${faDate(m.review.at)}` : ''}`}
        </span>
      </span>
      {code ? (
        <Button asChild variant="outline" size="sm">
          <Link to={`/certificates/${code}`}>
            <span dir="ltr">{code}</span>
          </Link>
        </Button>
      ) : (
        <Button size="sm" onClick={() => issue.mutate()} disabled={issue.isPending}>
          {issue.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Award aria-hidden="true" />}
          صدور گواهی
        </Button>
      )}
      {issue.error && <FormAlert className="w-full">{issue.error.message}</FormAlert>}
    </li>
  );
}

function RevokeForm() {
  const [code, setCode] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const revoke = useMutation({
    mutationFn: (c: string) => revokeCertificate(c, reason.trim()),
    onSuccess: (c) => {
      toast.success(`گواهی ${c.code} باطل شد.`);
      setCode('');
      setReason('');
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const c = normalizeCertificateCode(code);
    if (!c) return setError('شمارهٔ گواهی را به شکل SK-180-0427 وارد کنید.');
    if (reason.trim().length < 10) return setError('دلیل را حداقل در ۱۰ کاراکتر بنویسید.');
    setError(undefined);
    revoke.mutate(c);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-6" aria-labelledby="revoke-h">
      <h2 id="revoke-h" className="flex items-center gap-2 text-base font-extrabold text-ink">
        <Ban className="size-5 text-danger" aria-hidden="true" />
        ابطال گواهی
      </h2>
      <p className="text-[13px] leading-6 text-ink-2">گواهی باطل‌شده در استعلام عمومی «باطل‌شده» نمایش داده می‌شود و قابل بازگشت نیست.</p>
      <Field label="شمارهٔ گواهی">
        {(p) => <Input {...p} dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="SK-180-0427" className="text-left uppercase" />}
      </Field>
      <Field label="دلیل ابطال">{(p) => <Textarea {...p} value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={500} />}</Field>
      {(error || revoke.error) && <FormAlert>{error ?? revoke.error?.message}</FormAlert>}
      <Button type="submit" variant="destructive" className="w-full" disabled={revoke.isPending}>
        ابطال گواهی
      </Button>
    </form>
  );
}

/** `/admin/certificates` — approved members awaiting a certificate, plus revoke by number. */
export default function CertificatesAdminPage() {
  const list = useQuery({ queryKey: clubKeys.adminList('approved', 1), queryFn: () => fetchAdminMemberships('approved', 1, 100) });
  return (
    <div className="space-y-5 lg:space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">گواهی‌ها</h1>
          <p className="mt-1 text-sm text-ink-2">صدور شماره و QR فقط پس از تأیید داوری.</p>
        </div>
        <Button asChild variant="outline">
          <Link to="/verify-certificate">
            <BadgeCheck aria-hidden="true" />
            استعلام عمومی
          </Link>
        </Button>
      </header>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="rounded-card border border-line/70 bg-white shadow-card" aria-labelledby="await-h">
          <h2 id="await-h" className="border-b border-line px-5 py-4 text-base font-extrabold text-ink">
            آمادهٔ صدور گواهی
          </h2>
          {list.isLoading ? (
            <Skeleton className="m-5 h-16 rounded-card" />
          ) : list.error ? (
            <p role="alert" className="p-5 text-sm text-danger">
              {list.error.message}
            </p>
          ) : list.data?.items.length ? (
            <ul className="divide-y divide-line">
              {list.data.items.map((m) => (
                <IssueRow key={m.id} m={m} />
              ))}
            </ul>
          ) : (
            <EmptyState className="m-5" icon={Award} title="گواهی‌ای در انتظار صدور نیست" description="پس از تأیید ویدیو در صف داوری، عضو اینجا نمایش داده می‌شود." />
          )}
        </section>
        <RevokeForm />
      </div>
    </div>
  );
}
