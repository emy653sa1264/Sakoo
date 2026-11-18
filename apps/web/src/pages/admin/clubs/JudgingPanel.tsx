import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, Loader2, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { FormAlert } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { approveEvaluation, assignJudges, evaluateJudge, fetchJudges, judgeKeys } from '@/features/clubs/api';
import type { EvalDecision, MembershipDetail, PanelJudgeDto, ReviewScores } from '@/features/clubs/types';
import { faMoney, faNum, parseFaNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

const REASON_MESSAGE = 'دلیل را حداقل در ۱۰ کاراکتر بنویسید.';
const ORDINAL = ['اول', 'دوم', 'سوم'];
const DECISION: Record<EvalDecision, string> = { approve: 'تأیید', reject: 'رد', correction: 'درخواست اصلاح' };
const OUTCOME = { approved: 'تأیید', rejected: 'رد', correction_required: 'نیاز به اصلاح' } as const;
const SCORES: { key: keyof ReviewScores; label: string }[] = [
  { key: 'angle', label: 'زاویه' },
  { key: 'stability', label: 'پایداری' },
  { key: 'unassisted', label: 'اجرای بدون کمک' },
];
const selectCls = 'h-11 w-full rounded-control border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/20';

/** Step 1: choose exactly three active judges from the judges list. */
function AssignJudges({ m, onDone }: { m: MembershipDetail; onDone: (d: MembershipDetail) => void }) {
  const judges = useQuery({ queryKey: judgeKeys.list, queryFn: fetchJudges });
  const [picked, setPicked] = useState(['', '', '']);
  const assign = useMutation({
    mutationFn: () => assignJudges(m.id, picked),
    onSuccess: (d) => {
      toast.success('داوران تعیین شدند.');
      onDone(d);
    },
  });
  const active = judges.data?.filter((j) => j.active) ?? [];
  const valid = picked.every(Boolean) && new Set(picked).size === 3;
  return (
    <div className="space-y-3">
      <p className="text-[13px] leading-6 text-ink-2">برای این ویدیو دقیقاً سه داور انتخاب کنید. نتیجه با رأی اکثریت (۲ از ۳) ارزیابی‌های تأییدشده تعیین می‌شود.</p>
      {judges.isError && <FormAlert>{judges.error.message}</FormAlert>}
      {judges.data && active.length < 3 && <p className="text-sm text-danger">برای شروع، دست‌کم سه داور فعال در بخش «داوران» اضافه کنید.</p>}
      {ORDINAL.map((o, i) => (
        <div key={o}>
          <label htmlFor={`judge-${i}`} className="mb-1 block text-sm font-bold text-ink">{`داور ${o}`}</label>
          <select
            id={`judge-${i}`}
            className={selectCls}
            value={picked[i]}
            onChange={(e) => setPicked((p) => p.map((v, j) => (j === i ? e.target.value : v)))}
          >
            <option value="">انتخاب کنید</option>
            {active.map((j) => (
              <option key={j.id} value={j.id} disabled={picked.includes(j.id) && picked[i] !== j.id}>
                {j.name}
              </option>
            ))}
          </select>
        </div>
      ))}
      {assign.error && <FormAlert>{assign.error.message}</FormAlert>}
      <Button className="w-full" disabled={!valid || assign.isPending} onClick={() => assign.mutate()} aria-busy={assign.isPending || undefined}>
        {assign.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
        تعیین داوران
      </Button>
    </div>
  );
}

/** One judge: the recorded evaluation, the admin's approval of it, and the form to (re)record it. */
function JudgeRow({ m, j, onDone }: { m: MembershipDetail; j: PanelJudgeDto; onDone: (d: MembershipDetail) => void }) {
  const [editing, setEditing] = useState(false);
  const [decision, setDecision] = useState<EvalDecision>('approve');
  const [scores, setScores] = useState<Record<keyof ReviewScores, string>>({ angle: '', stability: '', unassisted: '' });
  const [feedback, setFeedback] = useState('');
  const [note, setNote] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [error, setError] = useState<string>();
  const done = (d: MembershipDetail) => {
    setEditing(false);
    setRejecting(false);
    onDone(d);
  };
  const evaluate = useMutation({ mutationFn: (b: Parameters<typeof evaluateJudge>[2]) => evaluateJudge(m.id, j.judgeId, b), onSuccess: done });
  const approve = useMutation({
    mutationFn: (b: Parameters<typeof approveEvaluation>[2]) => approveEvaluation(m.id, j.judgeId, b),
    onSuccess: (d, b) => {
      toast.success(b.decision === 'approve' ? `ارزیابی ${j.name} تأیید شد.` : `ارزیابی ${j.name} رد شد.`);
      done(d);
    },
  });

  const locked = j.approval?.status === 'approved';
  const e = j.evaluation;

  function save() {
    const parsed = SCORES.map(({ key }) => [key, scores[key].trim() === '' ? undefined : parseFaNumber(scores[key])] as const);
    if (parsed.some(([, v]) => v !== undefined && (!Number.isInteger(v) || v > 10))) return setError('امتیاز باید عددی بین ۰ تا ۱۰ باشد.');
    const filled = Object.fromEntries(parsed.filter(([, v]) => v !== undefined)) as ReviewScores;
    const text = feedback.trim();
    if (decision === 'approve' && Object.keys(filled).length < 3) return setError('برای تأیید، هر سه امتیاز را وارد کنید.');
    if (decision !== 'approve' && text.length < 10) return setError(REASON_MESSAGE);
    setError(undefined);
    evaluate.mutate({ decision, ...(Object.keys(filled).length ? { scores: filled } : {}), ...(text ? { feedback: text } : {}) });
  }

  return (
    <li className="space-y-3 rounded-card border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-ink">{j.name}</span>
        {j.approval && (
          <span className={cn('rounded-pill px-2.5 py-0.5 text-[12px] font-bold', locked ? 'bg-success-50 text-success' : 'bg-danger-50 text-danger')}>
            {locked ? 'ارزیابی تأیید شد' : 'ارزیابی رد شد'}
          </span>
        )}
      </div>

      {e ? (
        <div className="space-y-1 text-sm text-ink">
          <p>
            <span className="font-bold">{`رأی: ${DECISION[e.decision]}`}</span>
            {e.scores && SCORES.map((s) => (e.scores?.[s.key] !== undefined ? ` · ${s.label} ${faNum(e.scores[s.key]!)}` : ''))}
          </p>
          {e.feedback && <p className="leading-7 text-ink-2">{e.feedback}</p>}
        </div>
      ) : (
        <p className="text-sm text-ink-2">ارزیابی هنوز ثبت نشده است.</p>
      )}
      {j.approval?.note && <p className="text-sm text-danger">{`دلیل ردِ ارزیابی: ${j.approval.note}`}</p>}
      {locked && j.approval?.fee ? (
        <p className="text-[13px] text-ink-2">
          {`حق‌الزحمه: ${faMoney(j.approval.fee)} · ${j.approval.feeStatus === 'paid' ? 'به کیف پول داور واریز شد' : 'پرداخت‌نشده (داور حساب متصل ندارد)'}`}
        </p>
      ) : null}

      {!locked && !editing && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            {e ? 'ثبت دوبارهٔ ارزیابی' : 'ثبت ارزیابی'}
          </Button>
          {e && !j.approval && !rejecting && (
            <>
              <Button variant="outline" size="sm" className="text-success" disabled={approve.isPending} onClick={() => approve.mutate({ decision: 'approve' })}>
                <Check aria-hidden="true" />
                {`تأیید ارزیابی ${j.name}`}
              </Button>
              <Button variant="outline" size="sm" className="text-danger" onClick={() => setRejecting(true)}>
                <X aria-hidden="true" />
                {`رد ارزیابی ${j.name}`}
              </Button>
            </>
          )}
        </div>
      )}

      {rejecting && (
        <div className="space-y-2">
          <label htmlFor={`note-${j.judgeId}`} className="block text-sm font-bold text-ink">
            دلیل رد ارزیابی
          </label>
          <Textarea id={`note-${j.judgeId}`} rows={2} value={note} maxLength={500} onChange={(ev) => setNote(ev.target.value)} />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={approve.isPending}
              onClick={() => (note.trim().length < 10 ? setError(REASON_MESSAGE) : approve.mutate({ decision: 'reject', note: note.trim() }))}
            >
              ثبت رد ارزیابی
            </Button>
            <Button size="sm" variant="outline" onClick={() => setRejecting(false)}>
              انصراف
            </Button>
          </div>
        </div>
      )}

      {editing && (
        <div className="space-y-3 rounded-card bg-surface/60 p-3">
          <div>
            <label htmlFor={`dec-${j.judgeId}`} className="mb-1 block text-sm font-bold text-ink">
              رأی داور
            </label>
            <select id={`dec-${j.judgeId}`} className={selectCls} value={decision} onChange={(ev) => setDecision(ev.target.value as EvalDecision)}>
              {(Object.keys(DECISION) as EvalDecision[]).map((d) => (
                <option key={d} value={d}>
                  {DECISION[d]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {SCORES.map((s) => (
              <div key={s.key}>
                <label htmlFor={`sc-${j.judgeId}-${s.key}`} className="mb-1 block text-[12px] font-bold text-ink">{`${s.label} (از ۱۰)`}</label>
                <input
                  id={`sc-${j.judgeId}-${s.key}`}
                  inputMode="numeric"
                  maxLength={2}
                  value={scores[s.key]}
                  onChange={(ev) => setScores((c) => ({ ...c, [s.key]: ev.target.value }))}
                  className="h-11 w-full rounded-control border border-line bg-white text-center text-base font-bold text-ink outline-none focus:border-primary"
                />
              </div>
            ))}
          </div>
          <div>
            <label htmlFor={`fb-${j.judgeId}`} className="mb-1 block text-sm font-bold text-ink">
              توضیح داور
            </label>
            <Textarea id={`fb-${j.judgeId}`} rows={3} value={feedback} maxLength={1000} onChange={(ev) => setFeedback(ev.target.value)} />
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={save} disabled={evaluate.isPending}>
              ذخیرهٔ ارزیابی
            </Button>
            <Button size="sm" variant="outline" onClick={() => setEditing(false)}>
              انصراف
            </Button>
          </div>
        </div>
      )}
      {(error || evaluate.error || approve.error) && <FormAlert>{error ?? evaluate.error?.message ?? approve.error?.message}</FormAlert>}
    </li>
  );
}

/** «هیئت داوران»: three judges, each evaluation approved or rejected by the admin; the outcome follows the majority. */
export function JudgingPanel({ m, onDone }: { m: MembershipDetail; onDone: (d: MembershipDetail) => void }) {
  return (
    <section className="space-y-4 rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-6" aria-labelledby="panel-h">
      <h2 id="panel-h" className="text-base font-extrabold text-ink">
        هیئت داوران
      </h2>
      {m.judging ? (
        <>
          <ul className="space-y-3">
            {m.judging.judges.map((j) => (
              <JudgeRow key={j.judgeId} m={m} j={j} onDone={onDone} />
            ))}
          </ul>
          {m.judging.outcome ? (
            <p className="rounded-card bg-primary-50 p-3 text-sm font-bold text-primary">{`نتیجهٔ نهایی: ${OUTCOME[m.judging.outcome]}`}</p>
          ) : (
            <p className="text-[13px] text-ink-2">پس از تأیید هر سه ارزیابی، نتیجه با رأی اکثریت ثبت می‌شود.</p>
          )}
        </>
      ) : m.status === 'under_review' ? (
        <AssignJudges m={m} onDone={onDone} />
      ) : null}
    </section>
  );
}
