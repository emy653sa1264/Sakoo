import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Check, ChevronRight, Download, FileText, Loader2, Video, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { FormAlert } from '@/components/auth/fields';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useFileBlob } from '@/features/admin/useFileBlob';
import { clubKeys, fetchAdminMembership, issueCertificate, reviewMembership, useClub } from '@/features/clubs/api';
import type { MembershipDetail, ReviewScores } from '@/features/clubs/types';
import { faDate, faFileSize, faNum, faTime, parseFaNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Initials } from '../components/RegistrationQueue';
import { AppealDecision } from './AppealDecision';
import { JudgingPanel } from './JudgingPanel';

const REASON_MESSAGE = 'دلیل را حداقل در ۱۰ کاراکتر بنویسید.';
const SCORES: { key: keyof ReviewScores; label: string; hint: string }[] = [
  { key: 'angle', label: 'زاویه', hint: 'نزدیکی به ۱۸۰ درجهٔ کامل' },
  { key: 'stability', label: 'پایداری', hint: 'حفظ حالت حداقل ۵ ثانیه' },
  { key: 'unassisted', label: 'اجرای بدون کمک', hint: 'بدون تکیه بر دست یا وسیله' },
];
const DECISION_LABEL = { approve: 'تأیید', reject: 'رد', correction: 'درخواست اصلاح' } as const;

type Decision = keyof typeof DECISION_LABEL;

function VideoPanel({ m }: { m: MembershipDetail }) {
  const file = m.videoFile;
  const { url, isLoading, error } = useFileBlob(file?.id);
  return (
    <section className="rounded-card border border-line/70 bg-white p-4 shadow-card sm:p-5" aria-labelledby="video-h">
      <h2 id="video-h" className="sr-only">
        ویدیو
      </h2>
      <div className="grid aspect-video place-items-center overflow-hidden rounded-card bg-navy text-white/70">
        {url ? (
          <video src={url} controls playsInline preload="metadata" aria-label="ویدیوی ارسالی" className="size-full bg-black object-contain" />
        ) : isLoading ? (
          <Loader2 className="size-8 animate-spin" aria-label="در حال بارگذاری ویدیو" />
        ) : (
          <span className="flex flex-col items-center gap-2 text-sm">
            <Video className="size-7" aria-hidden="true" />
            {error ? (error as Error).message : 'ویدیویی ارسال نشده است'}
          </span>
        )}
      </div>
      {file && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-ink-2">
          <span>
            <span dir="ltr">{file.originalName}</span>
            {` · ${faFileSize(file.size)}`}
            {m.video && ` · ارسال ${faDate(m.video.submittedAt)} ساعت ${faTime(m.video.submittedAt)}`}
            {m.submissionCount > 1 && ` · ارسال ${faNum(m.submissionCount)}م`}
          </span>
          {url && (
            <a href={url} download={file.originalName} className="inline-flex items-center gap-1 font-bold text-primary">
              <Download className="size-4" aria-hidden="true" />
              دانلود
            </a>
          )}
        </div>
      )}
    </section>
  );
}

function DecisionForm({ m, onDone }: { m: MembershipDetail; onDone: (next: Partial<MembershipDetail>) => void }) {
  const [scores, setScores] = useState<Record<keyof ReviewScores, string>>({ angle: '', stability: '', unassisted: '' });
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState<string>();
  const review = useMutation({
    mutationFn: (body: Parameters<typeof reviewMembership>[1]) => reviewMembership(m.id, body),
    onSuccess: (res, body) => {
      toast.success(`تصمیم «${DECISION_LABEL[body.decision]}» ثبت شد.`);
      onDone(res);
    },
  });

  const parsed = Object.fromEntries(
    SCORES.map(({ key }) => {
      if (scores[key].trim() === '') return [key, undefined];
      const v = parseFaNumber(scores[key]);
      return [key, Number.isInteger(v) && v <= 10 ? v : NaN];
    }),
  ) as Record<keyof ReviewScores, number | undefined>;

  function decide(decision: Decision) {
    if (Object.values(parsed).some((v) => Number.isNaN(v))) return setError('امتیاز باید عددی بین ۰ تا ۱۰ باشد.');
    const filled = Object.fromEntries(Object.entries(parsed).filter(([, v]) => v !== undefined)) as ReviewScores;
    const text = feedback.trim();
    if (decision === 'approve' && Object.keys(filled).length < 3) return setError('برای تأیید، هر سه امتیاز را وارد کنید.');
    if (decision !== 'approve' && text.length < 10) return setError(REASON_MESSAGE);
    setError(undefined);
    review.mutate({
      decision,
      ...(Object.keys(filled).length ? { scores: filled } : {}),
      ...(text ? { feedback: text } : {}),
    });
  }

  const busy = review.isPending;
  return (
    <section className="rounded-card border border-line/70 bg-white shadow-card" aria-labelledby="decide-h">
      <div className="space-y-5 p-5 sm:p-6">
        <h2 id="decide-h" className="text-base font-extrabold text-ink">
          داوری
        </h2>
        <div className="space-y-3">
          {SCORES.map((s) => (
            <div key={s.key} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <label htmlFor={`score-${s.key}`} className="block text-sm font-bold text-ink">
                  {s.label}
                </label>
                <p id={`score-${s.key}-hint`} className="text-[12px] text-ink-2">
                  {s.hint}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  id={`score-${s.key}`}
                  aria-describedby={`score-${s.key}-hint`}
                  inputMode="numeric"
                  maxLength={2}
                  value={scores[s.key]}
                  onChange={(e) => setScores((c) => ({ ...c, [s.key]: e.target.value }))}
                  aria-invalid={Number.isNaN(parsed[s.key]) || undefined}
                  className="h-11 w-16 rounded-control border border-line bg-white text-center text-base font-bold text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/20 aria-invalid:border-danger"
                />
                <span className="text-[13px] text-ink-2">از ۱۰</span>
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-2">
          <label htmlFor="club-feedback" className="block text-sm font-bold text-ink">
            پیام به متقاضی
          </label>
          <Textarea
            id="club-feedback"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            maxLength={1000}
            rows={4}
            placeholder="برای رد یا درخواست اصلاح، دلیل را دقیق بنویسید؛ مثلاً «دوربین از روبه‌رو نیست، از ارتفاع لگن دوباره ضبط کنید.»"
          />
        </div>
        {(error || review.error) && <FormAlert>{error ?? review.error?.message}</FormAlert>}
      </div>
      <div className="grid grid-cols-[1fr_1.6fr_1fr] gap-2 border-t border-line bg-surface/60 p-4 sm:p-5 [&>button]:px-2">
        <Button variant="outline" onClick={() => decide('approve')} disabled={busy} className="text-success">
          <Check aria-hidden="true" />
          تأیید
        </Button>
        <Button onClick={() => decide('correction')} disabled={busy}>
          <FileText aria-hidden="true" />
          درخواست اصلاح
        </Button>
        <Button variant="outline" onClick={() => decide('reject')} disabled={busy} className="text-danger">
          <X aria-hidden="true" />
          رد
        </Button>
      </div>
    </section>
  );
}

function ReviewResult({ m, onIssued }: { m: MembershipDetail; onIssued: (code: string) => void }) {
  const issue = useMutation({
    mutationFn: () => issueCertificate(m.id),
    onSuccess: (c) => {
      toast.success(`گواهی ${c.code} صادر شد.`);
      onIssued(c.code);
    },
  });
  const r = m.review;
  return (
    <section className="space-y-4 rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-6" aria-labelledby="result-h">
      <div className="flex items-center justify-between gap-3">
        <h2 id="result-h" className="text-base font-extrabold text-ink">
          نتیجهٔ داوری
        </h2>
        <StatusBadge status={m.status} />
      </div>
      {r?.scores && (
        <dl className="grid grid-cols-3 gap-2 text-center">
          {SCORES.map((s) => (
            <div key={s.key} className="rounded-control bg-surface p-3">
              <dt className="text-[12px] text-ink-2">{s.label}</dt>
              <dd className="mt-1 text-lg font-black text-ink">{r.scores?.[s.key] !== undefined ? faNum(r.scores[s.key]!) : '—'}</dd>
            </div>
          ))}
        </dl>
      )}
      {r?.feedback && <p className="rounded-card bg-primary-50 p-4 text-sm leading-7 text-ink">{r.feedback}</p>}
      {r?.at && <p className="text-[13px] text-ink-2">{`${faDate(r.at)} · ساعت ${faTime(r.at)}`}</p>}
      {m.status === 'approved' && (
        <>
          <Button className="w-full" onClick={() => issue.mutate()} disabled={issue.isPending} aria-busy={issue.isPending || undefined}>
            {issue.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Award aria-hidden="true" />}
            صدور گواهی
          </Button>
          {issue.error && <FormAlert>{issue.error.message}</FormAlert>}
        </>
      )}
      {m.certificateCode && (
        <Button asChild variant="outline" className="w-full">
          <Link to={`/certificates/${m.certificateCode}`}>
            <Award aria-hidden="true" />
            {`مشاهدهٔ گواهی `}
            <span dir="ltr">{m.certificateCode}</span>
          </Link>
        </Button>
      )}
    </section>
  );
}

/** `/admin/clubs/:id` — review one submission: play the private video, score, decide, then issue the certificate. */
export default function ClubReviewPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: clubKeys.adminDetail(id), queryFn: () => fetchAdminMembership(id) });
  const club = useClub(q.data?.clubSlug ?? '');
  const m = q.data;

  const merge = (next: Partial<MembershipDetail>) => {
    qc.setQueryData<MembershipDetail>(clubKeys.adminDetail(id), (old) => (old ? { ...old, ...next } : old));
    void qc.invalidateQueries({ queryKey: clubKeys.admin, predicate: (k) => k.queryKey[2] !== 'detail' });
  };

  return (
    <div className="space-y-5">
      <Link to="/admin/clubs" className="inline-flex items-center gap-1 text-sm font-bold text-ink-2 hover:text-ink">
        <ChevronRight className="size-4" aria-hidden="true" />
        صف داوری
      </Link>

      {q.isLoading ? (
        <Skeleton className="h-96 rounded-card" />
      ) : q.error || !m ? (
        <FormAlert>{q.error?.message ?? 'یافت نشد.'}</FormAlert>
      ) : (
        <>
          <header className="flex flex-wrap items-center gap-3">
            <Initials id={m.id} name={m.holderName} className="size-14 text-xl" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[24px] leading-tight font-extrabold text-ink sm:text-h2">{m.holderName}</h1>
                <StatusBadge status={m.status} />
              </div>
              <p className="mt-1 text-[13px] text-ink-2">
                {`${m.clubTitle} · ${m.disciplineName}`}
                {m.mobile && (
                  <>
                    {' · '}
                    <span dir="ltr">{faNum(m.mobile)}</span>
                  </>
                )}
              </p>
            </div>
          </header>

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
            <div className="min-w-0">
              <VideoPanel m={m} />
            </div>
            <aside className="space-y-5 xl:sticky xl:top-6 xl:col-start-2 xl:row-span-2 xl:row-start-1" aria-label="تصمیم داوری">
              {m.status === 'under_review' ? (
                <>
                  <JudgingPanel m={m} onDone={merge} />
                  {!m.judging && <DecisionForm m={m} onDone={merge} />}
                </>
              ) : (
                <>
                  <ReviewResult m={m} onIssued={(code) => merge({ status: 'certificate_issued', certificateCode: code })} />
                  {m.judging && <JudgingPanel m={m} onDone={merge} />}
                  {m.appeal && <AppealDecision m={m} onDone={merge} />}
                </>
              )}
            </aside>
            <div className="min-w-0 space-y-5">
              {club.data && (
                <section className="rounded-card border border-line/70 bg-white p-5 shadow-card">
                  <h2 className="text-base font-extrabold text-ink">استاندارد ضبط ویدیو</h2>
                  <ul className="mt-3 space-y-2">
                    {[...club.data.requirements, ...club.data.videoStandards].map((t) => (
                      <li key={t} className="flex items-start gap-2 text-sm text-ink-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                        {t}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <section className="rounded-card border border-line/70 bg-white p-5 shadow-card">
                <h2 className="text-base font-extrabold text-ink">تاریخچه</h2>
                <ol className="mt-3 space-y-2.5">
                  {[...m.history].reverse().map((h, i) => (
                    <li key={`${h.status}-${h.at}-${i}`} className={cn('flex flex-wrap items-center gap-2 text-[13px] text-ink-2')}>
                      <StatusBadge status={h.status} className="h-6 text-[12px]" />
                      <span>{`${faDate(h.at)} · ${faTime(h.at)}`}</span>
                      {h.note && <span className="w-full text-ink">{h.note}</span>}
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
