import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CreditCard, Info, Loader2, MessageSquareWarning, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { AuthShell } from '@/components/auth/AuthShell';
import { Field, FormAlert } from '@/components/auth/fields';
import { Stepper } from '@/components/common/Stepper';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  clubKeys,
  joinClub,
  startClubPayment,
  submitClubVideo,
  useClub,
  useMembership,
  verifyClubPayment,
} from '@/features/clubs/api';
import { joinStepFor, dayMonth } from '@/features/clubs/steps';
import { hasMembership, type Membership, type ProClub } from '@/features/clubs/types';
import { VideoCapture } from '@/features/clubs/VideoCapture';
import type { StoredFileDto } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { faMoney, faNum } from '@/lib/format';
import { useDisciplines } from '@/lib/queries';

const STEPS = ['عضویت', 'پرداخت', 'ارسال ویدیو'];
const selectClass =
  'h-12 w-full rounded-control border border-line bg-white px-3.5 text-[15px] text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/20';

function useSetMembership(slug: string) {
  const qc = useQueryClient();
  return (m: Membership) => qc.setQueryData(clubKeys.membership(slug), m);
}

/* ---------- step 1: discipline (+ name when the account has none) ---------- */

function InfoStep({ club, m, onBack }: { club: ProClub; m?: Membership; onBack: () => void }) {
  const { user } = useAuth();
  const disciplines = useDisciplines();
  const set = useSetMembership(club.slug);
  const needsName = !user?.firstName || !user?.lastName;
  const [disciplineId, setDisciplineId] = useState(m?.disciplineId ?? '');
  const [firstName, setFirst] = useState('');
  const [lastName, setLast] = useState('');
  const [touched, setTouched] = useState(false);

  const join = useMutation({
    mutationFn: () => joinClub(club.slug, { disciplineId, ...(needsName ? { firstName: firstName.trim(), lastName: lastName.trim() } : {}) }),
    onSuccess: set,
  });

  const errors = {
    discipline: !disciplineId ? 'رشتهٔ ورزشی را انتخاب کنید.' : undefined,
    first: needsName && firstName.trim().length < 2 ? 'نام را وارد کنید.' : undefined,
    last: needsName && lastName.trim().length < 2 ? 'نام خانوادگی را وارد کنید.' : undefined,
  };
  const valid = !errors.discipline && !errors.first && !errors.last;

  function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (valid) join.mutate();
  }

  return (
    <AuthShell
      title={`عضویت در ${club.title}`}
      onBack={onBack}
      actions={
        <Button type="submit" form="join-form" className="w-full" aria-busy={join.isPending || undefined} disabled={join.isPending}>
          {join.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
          ادامه
        </Button>
      }
    >
      <Stepper steps={STEPS} current={0} variant="bar" doneTone="primary" className="mt-2" />
      <form id="join-form" onSubmit={submit} noValidate className="mt-6 space-y-5">
        {m?.status === 'rejected' && (
          <p className="flex items-start gap-2 rounded-card bg-surface p-4 text-[13px] leading-6 text-ink-2">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            تلاش قبلی شما رد شد. با پرداخت و ویدیوی تازه دوباره شروع کنید.
          </p>
        )}
        <Field label="رشتهٔ ورزشی" error={touched ? errors.discipline : undefined}>
          {(p) => (
            <select {...p} value={disciplineId} onChange={(e) => setDisciplineId(e.target.value)} className={selectClass}>
              <option value="">انتخاب کنید</option>
              {disciplines.data?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        {needsName ? (
          <>
            <p className="text-[13px] leading-6 text-ink-2">نام شما همان‌طور که اینجا می‌نویسید روی گواهی درج می‌شود.</p>
            <Field label="نام" error={touched ? errors.first : undefined}>
              {(p) => <Input {...p} value={firstName} onChange={(e) => setFirst(e.target.value)} autoComplete="given-name" maxLength={80} />}
            </Field>
            <Field label="نام خانوادگی" error={touched ? errors.last : undefined}>
              {(p) => <Input {...p} value={lastName} onChange={(e) => setLast(e.target.value)} autoComplete="family-name" maxLength={80} />}
            </Field>
          </>
        ) : (
          <p className="rounded-card bg-surface p-4 text-sm text-ink-2">
            {'نام روی گواهی: '}
            <strong className="text-ink">{`${user!.firstName} ${user!.lastName}`}</strong>
          </p>
        )}
        {join.error && <FormAlert>{join.error.message}</FormAlert>}
      </form>
    </AuthShell>
  );
}

/* ---------- step 2: payment (separate from approval) ---------- */

function PaymentStep({ club, m, onBack }: { club: ProClub; m: Membership; onBack: () => void }) {
  const set = useSetMembership(club.slug);
  const [params, setParams] = useSearchParams();
  const [mockTrack, setMockTrack] = useState<string>();

  const verify = useMutation({ mutationFn: (trackId: string) => verifyClubPayment(club.slug, trackId), onSuccess: set });
  const start = useMutation({
    mutationFn: () => startClubPayment(club.slug),
    onSuccess: ({ amount: _a, trackId, payUrl, ...membership }) => {
      set(membership);
      if (!payUrl || !trackId) return; // free club: already video_pending
      // The dev/test gateway has no page of its own: confirm it right here.
      if (new URL(payUrl, window.location.origin).pathname.startsWith('/mock-pay/')) setMockTrack(trackId);
      else window.location.assign(payUrl);
    },
  });

  // Back from a real gateway with ?trackId= → verify once.
  const returned = params.get('trackId');
  const verifiedOnce = useRef(false);
  useEffect(() => {
    if (!returned || verifiedOnce.current || m.status !== 'payment_pending') return;
    verifiedOnce.current = true;
    verify.mutate(returned, { onSettled: () => setParams({}, { replace: true }) });
  }, [returned, m.status, verify, setParams]);

  const busy = start.isPending || verify.isPending;
  const error = start.error ?? verify.error;

  return (
    <AuthShell
      title="پرداخت حق عضویت"
      onBack={onBack}
      actions={
        !mockTrack && (
          <Button className="w-full" onClick={() => start.mutate()} disabled={busy} aria-busy={busy || undefined}>
            {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CreditCard data-icon="inline-start" aria-hidden="true" />}
            {club.fee ? `پرداخت ${faMoney(club.fee)}` : 'ادامه (رایگان)'}
          </Button>
        )
      }
    >
      <Stepper steps={STEPS} current={1} variant="bar" doneTone="primary" className="mt-2" />
      <dl className="mt-6 divide-y divide-line rounded-card border border-line">
        {[
          ['کلوب', club.title],
          ['رشته', m.disciplineName],
          ['نام روی گواهی', m.holderName],
        ].map(([k, v]) => (
          <div key={k} className="flex items-center justify-between gap-3 p-4 text-sm">
            <dt className="text-ink-2">{k}</dt>
            <dd className="font-bold text-ink">{v}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 p-4">
          <dt className="text-sm text-ink-2">حق عضویت</dt>
          <dd className="text-lg font-black text-ink">{club.fee ? faMoney(club.fee) : 'رایگان'}</dd>
        </div>
      </dl>
      <p className="mt-4 flex items-start gap-2 rounded-card bg-primary-50 p-4 text-[13px] leading-6 text-ink">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        پرداخت به معنی تأیید دستاورد نیست؛ گواهی فقط بعد از داوری ویدیوی شما صادر می‌شود.
      </p>

      {mockTrack && (
        <section aria-label="درگاه پرداخت آزمایشی" className="mt-5 rounded-card border-2 border-dashed border-warning/40 bg-warning-50 p-4">
          <p className="text-sm font-bold text-ink">درگاه پرداخت آزمایشی</p>
          <p className="mt-1 text-[13px] leading-6 text-ink-2">در محیط آزمایشی پولی جابه‌جا نمی‌شود. نتیجهٔ پرداخت را انتخاب کنید.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button onClick={() => verify.mutate(mockTrack)} disabled={verify.isPending}>
              پرداخت موفق (آزمایشی)
            </Button>
            <Button variant="outline" onClick={() => setMockTrack(undefined)} disabled={verify.isPending}>
              انصراف
            </Button>
          </div>
        </section>
      )}
      {error && <FormAlert className="mt-4">{error.message}</FormAlert>}
    </AuthShell>
  );
}

/* ---------- step 3: video ---------- */

function VideoStep({ club, m, onBack }: { club: ProClub; m: Membership; onBack: () => void }) {
  const set = useSetMembership(club.slug);
  const [file, setFile] = useState<StoredFileDto>();
  const send = useMutation({ mutationFn: (fileId: string) => submitClubVideo(club.slug, fileId), onSuccess: set });
  const feedback = m.status === 'correction_required' ? m.review?.feedback : undefined;

  return (
    <AuthShell
      title="ارسال ویدیو"
      onBack={onBack}
      actions={
        <Button className="w-full" disabled={!file || send.isPending} aria-busy={send.isPending || undefined} onClick={() => file && send.mutate(file.id)}>
          {send.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
          ارسال برای داوری
        </Button>
      }
    >
      <Stepper steps={STEPS} current={2} variant="bar" doneTone="primary" className="mt-2" />
      <h2 className="mt-5 text-lg font-extrabold text-ink">ویدیوی خود را ارسال کنید</h2>
      <p className="mt-1 text-[13px] leading-6 text-ink-2">{club.videoStandards.join('؛ ')}</p>
      {feedback && (
        <div className="mt-4 flex items-start gap-3 rounded-card bg-primary-50 p-4">
          <MessageSquareWarning className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold text-primary">نظر داوران</p>
            <p className="mt-1 text-sm leading-7 text-ink">{feedback}</p>
          </div>
        </div>
      )}
      <div className="mt-4">
        <VideoCapture onChange={setFile} />
      </div>
      {send.error && <FormAlert className="mt-4">{send.error.message}</FormAlert>}
    </AuthShell>
  );
}

/* ---------- done ---------- */

function DoneStep({ club, m }: { club: ProClub; m: Membership }) {
  const issued = m.status === 'certificate_issued' && m.certificateCode;
  return (
    <AuthShell title={club.title}>
      <div className="flex flex-col items-center py-10 text-center">
        <span className="grid size-20 place-items-center rounded-full bg-success-50 text-success">
          <CheckCircle2 className="size-10" aria-hidden="true" />
        </span>
        <h2 className="mt-5 text-[22px] font-extrabold text-ink">{issued ? 'گواهی شما صادر شده است' : 'ویدیو برای داوری ارسال شد'}</h2>
        <p className="mt-2 max-w-[320px] text-sm leading-7 text-ink-2">
          {issued
            ? 'گواهی را ببینید، چاپ کنید یا لینک استعلامش را به اشتراک بگذارید.'
            : m.reviewDueAt
              ? `داوران تا ${dayMonth(m.reviewDueAt)} نتیجه را اعلام می‌کنند.`
              : `داوری تا ${faNum(club.reviewDays)} روز کاری طول می‌کشد.`}
        </p>
        <div className="mt-6 flex w-full flex-col gap-2">
          {issued && (
            <Button asChild>
              <Link to={`/certificates/${m.certificateCode}`}>مشاهدهٔ گواهی</Link>
            </Button>
          )}
          <Button asChild variant="outline">
            <Link to={`/professional-clubs/${club.slug}`}>مشاهدهٔ وضعیت عضویت</Link>
          </Button>
        </div>
      </div>
    </AuthShell>
  );
}

/** `/professional-clubs/:slug/join` — status-driven: join → pay → upload video; resumes at whichever step is open. */
export function JoinClubPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const clubQ = useClub(slug);
  const memQ = useMembership(slug);
  const back = () => navigate(`/professional-clubs/${slug}`);

  if (clubQ.isLoading || memQ.isLoading) {
    return (
      <AuthShell title="عضویت در کلوب" onBack={back}>
        <Skeleton className="mt-4 h-80 rounded-card" />
      </AuthShell>
    );
  }
  const error = clubQ.error ?? memQ.error;
  if (error || !clubQ.data) {
    return (
      <AuthShell title="عضویت در کلوب" onBack={back}>
        <FormAlert className="mt-4">{error?.message ?? 'این کلوب پیدا نشد.'}</FormAlert>
      </AuthShell>
    );
  }
  const club = clubQ.data;
  const m = hasMembership(memQ.data) ? memQ.data : undefined;
  switch (joinStepFor(m)) {
    case 'info':
      return <InfoStep club={club} m={m} onBack={back} />;
    case 'payment':
      return <PaymentStep club={club} m={m!} onBack={back} />;
    case 'video':
      return <VideoStep club={club} m={m!} onBack={back} />;
    default:
      return <DoneStep club={club} m={m!} />;
  }
}

export default JoinClubPage;
