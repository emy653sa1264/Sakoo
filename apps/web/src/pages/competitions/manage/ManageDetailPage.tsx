import type { BracketSummaryDto, MatchDto, RegistrationDto } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  addReferee, approveCompetition, cancelCompetition, categorizeAll, closeRegistration, compKeys, confirmMatch, correctMatch, fetchCategories, fetchFinance, fetchManagedBrackets, fetchManagedOne,
  fetchPreview, fetchReferees, fetchRegistrations, finishCompetition, generateBrackets, organizerCancelRegistration, PAY_STATUS_LABEL, publishResults, REG_STATUS_LABEL, rejectCompetition, removeReferee,
  startCompetition, submitCompetition, submitResult, weighIn, faIsoDate,
} from '@/features/competitions/api';
import { faMoney, faNum, parseFaNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { BracketsView, chip, CompetitionStatusPill, selectClass, useManageBase } from '../parts';
import { CategoriesTable } from '../CompetitionDetailPage';

const fail = (e: unknown) => toast.error((e as Error).message);
type Tab = 'registrations' | 'brackets' | 'referees' | 'finance';
const TAB_LABEL: Record<Tab, string> = { registrations: 'ثبت‌نام‌ها و وزن‌کشی', brackets: 'جدول‌ها و نتایج', referees: 'داوران', finance: 'مالی' };

function Confirm({ label, text, onConfirm, variant = 'outline', disabled }: { label: string; text: string; onConfirm: () => void; variant?: 'outline' | 'default'; disabled?: boolean }) {
  return (
    <Button type="button" variant={variant} disabled={disabled} onClick={() => { if (window.confirm(text)) onConfirm(); }}>{label}</Button>
  );
}

function ReasonBox({ label, onSubmit, onClose }: { label: string; onSubmit: (reason: string) => void; onClose: () => void }) {
  const [reason, setReason] = useState('');
  return (
    <div className="w-full space-y-2 rounded-control border border-line bg-surface p-3">
      <Textarea aria-label="دلیل" rows={2} maxLength={200} placeholder="دلیل (۳ تا ۲۰۰ نویسه)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={reason.trim().length < 3} onClick={() => onSubmit(reason.trim())}>{label}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>انصراف</Button>
      </div>
    </div>
  );
}

export function MatchEditor({ m, competitionId, started, finished }: { m: MatchDto; competitionId: string; started: boolean; finished: boolean }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [one, setOne] = useState(String(m.scoreOne ?? ''));
  const [two, setTwo] = useState(String(m.scoreTwo ?? ''));
  const [winner, setWinner] = useState<string>(m.winner ?? '');
  const [reason, setReason] = useState('');
  const done = () => { setOpen(false); return qc.invalidateQueries({ queryKey: compKeys.all }); };
  const body = { scoreOne: parseFaNumber(one) || 0, scoreTwo: parseFaNumber(two) || 0, winner: winner as 'one' | 'two' | 'draw' };
  const submit = useMutation({ mutationFn: () => (m.status === 'confirmed' ? correctMatch(m.id, { ...body, reason }) : submitResult(m.id, body)), onSuccess: () => { toast.success('نتیجه ثبت شد.'); return done(); }, onError: fail });
  const confirm = useMutation({ mutationFn: () => confirmMatch(m.id), onSuccess: () => { toast.success('نتیجه تأیید شد.'); return done(); }, onError: fail });
  void competitionId;
  if (!started || m.bye || !m.one || !m.two || m.status === 'pending') return null;
  if (finished && m.status !== 'confirmed') return null;
  const correcting = m.status === 'confirmed';
  return (
    <div className="space-y-2 text-[13px]">
      {!open ? (
        <div className="flex flex-wrap gap-1.5">
          <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>{correcting ? 'اصلاح نتیجه' : m.status === 'submitted' ? 'ویرایش نتیجه' : 'ثبت نتیجه'}</Button>
          {m.status === 'submitted' && <Button type="button" size="sm" disabled={confirm.isPending} onClick={() => confirm.mutate()}>تأیید نتیجه</Button>}
        </div>
      ) : (
        <form className="space-y-2" aria-label={`نتیجهٔ مسابقهٔ ${m.number}`} onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
          <div className="grid grid-cols-2 gap-1.5">
            <Input aria-label="امتیاز اول" inputMode="numeric" className="h-9" value={one} onChange={(e) => setOne(e.target.value)} />
            <Input aria-label="امتیاز دوم" inputMode="numeric" className="h-9" value={two} onChange={(e) => setTwo(e.target.value)} />
          </div>
          <select aria-label="برنده" className={cn(selectClass, 'h-9 text-[13px]')} value={winner} onChange={(e) => setWinner(e.target.value)}>
            <option value="">برنده…</option>
            <option value="one">{m.one.athleteName}</option>
            <option value="two">{m.two.athleteName}</option>
            <option value="draw">مساوی</option>
          </select>
          {correcting && <Input aria-label="دلیل اصلاح" className="h-9" placeholder="دلیل اصلاح" value={reason} onChange={(e) => setReason(e.target.value)} />}
          <div className="flex gap-1.5">
            <Button type="submit" size="sm" disabled={!winner || submit.isPending || (correcting && reason.trim().length < 3)}>ذخیره</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>بستن</Button>
          </div>
        </form>
      )}
    </div>
  );
}

function RegistrationRow({ r, cid, canWeigh }: { r: RegistrationDto; cid: string; canWeigh: boolean }) {
  const qc = useQueryClient();
  const [w, setW] = useState(r.weighedWeight === undefined ? '' : String(r.weighedWeight));
  const refresh = () => qc.invalidateQueries({ queryKey: compKeys.all });
  const weigh = useMutation({ mutationFn: () => weighIn(cid, r.id, parseFaNumber(w)), onSuccess: () => { toast.success('وزن ثبت شد.'); return refresh(); }, onError: fail });
  const cancel = useMutation({ mutationFn: () => organizerCancelRegistration(cid, r.id), onSuccess: () => { toast.success('ثبت‌نام لغو و هزینه بازپرداخت شد.'); return refresh(); }, onError: fail });
  const active = r.status === 'registered';
  return (
    <tr className="border-t border-line align-middle">
      <td className="p-2 font-bold text-ink">{r.athleteName}{r.clubName ? <span className="block text-[12px] font-normal text-ink-2">{r.clubName}</span> : null}</td>
      <td className="p-2">{r.category?.label ?? '—'}{r.eligibility === 'ineligible' && <span className="block text-[12px] font-bold text-danger">خارج از دسته‌ها</span>}</td>
      <td className="p-2">{faNum(r.declaredWeight)}</td>
      <td className="p-2">
        {active && canWeigh ? (
          <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); weigh.mutate(); }}>
            <Input aria-label={`وزن رسمی ${r.athleteName}`} inputMode="decimal" className="h-9 w-20" value={w} onChange={(e) => setW(e.target.value)} />
            <Button type="submit" size="sm" variant="outline" disabled={!(parseFaNumber(w) > 0) || weigh.isPending}>ثبت وزن</Button>
          </form>
        ) : r.weighedWeight !== undefined ? faNum(r.weighedWeight) : '—'}
      </td>
      <td className="p-2">{REG_STATUS_LABEL[r.status]} · {PAY_STATUS_LABEL[r.paymentStatus]}</td>
      <td className="p-2">
        {active && canWeigh && <Button type="button" size="sm" variant="ghost" aria-label={`لغو ثبت‌نام ${r.athleteName}`} onClick={() => { if (window.confirm('ثبت‌نام این ورزشکار لغو و هزینه بازپرداخت شود؟')) cancel.mutate(); }}>لغو</Button>}
      </td>
    </tr>
  );
}

const PREVIEW_STATUS: Record<BracketSummaryDto['status'], string> = { ready: 'آماده', needs_merge: 'کمتر از ۲ نفر · نیاز به ادغام', locked: 'قفل (دارای نتیجه)', has_unweighed: 'وزن تأییدنشده' };
const FORMAT_LABEL: Record<string, string> = { single_elimination: 'حذفی تکی', round_robin: 'دوره‌ای', none: '—' };

/** /club|coach|admin/competitions/:id — organizer console (admin sees the approval bar). */
export default function ManageDetailPage() {
  const { id = '' } = useParams();
  const base = useManageBase();
  const isAdmin = base === '/admin';
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('registrations');
  const [reasonFor, setReasonFor] = useState<'reject' | 'cancel'>();
  const [mobile, setMobile] = useState('');

  const q = useQuery({ queryKey: compKeys.manageOne(id), queryFn: () => fetchManagedOne(id) });
  const c = q.data;
  const regs = useQuery({ queryKey: compKeys.regs(id), queryFn: () => fetchRegistrations(id), enabled: !!c && tab === 'registrations' });
  const brackets = useQuery({ queryKey: compKeys.mBrackets(id), queryFn: () => fetchManagedBrackets(id), enabled: !!c && tab === 'brackets' });
  const preview = useQuery({ queryKey: compKeys.preview(id), queryFn: () => fetchPreview(id), enabled: c?.status === 'registration_closed' && tab === 'brackets' });
  const cats = useQuery({ queryKey: ['competitions', 'manage', id, 'categories'], queryFn: () => fetchCategories(id), enabled: !!c && tab === 'brackets' });
  const referees = useQuery({ queryKey: ['competitions', 'manage', id, 'referees'], queryFn: () => fetchReferees(id), enabled: !!c && tab === 'referees' });
  const finance = useQuery({ queryKey: ['competitions', 'manage', id, 'finance'], queryFn: () => fetchFinance(id), enabled: !!c && tab === 'finance' });

  const refresh = () => qc.invalidateQueries({ queryKey: compKeys.all });
  const run = (fn: () => Promise<unknown>, ok: string) => ({ mutationFn: fn, onSuccess: () => { toast.success(ok); setReasonFor(undefined); return refresh(); }, onError: fail });
  const submit = useMutation(run(() => submitCompetition(id), 'برای تأیید ارسال شد.'));
  const approve = useMutation(run(() => approveCompetition(id), 'مسابقه تأیید و ثبت‌نام باز شد.'));
  const reject = useMutation({ ...run(() => Promise.resolve(), 'مسابقه رد شد.'), mutationFn: (reason: string) => rejectCompetition(id, reason) });
  const cancel = useMutation({ ...run(() => Promise.resolve(), 'مسابقه لغو و ثبت‌نام‌ها بازپرداخت شد.'), mutationFn: (reason: string) => cancelCompetition(id, reason) });
  const close = useMutation(run(() => closeRegistration(id), 'ثبت‌نام بسته شد.'));
  const generate = useMutation({
    mutationFn: () => generateBrackets(id),
    onSuccess: (r) => { toast.success(`جدول ${faNum(r.generated.length)} دسته تولید شد.`); return refresh(); },
    onError: fail,
  });
  const categorize = useMutation({ mutationFn: () => categorizeAll(id), onSuccess: (r) => { toast.success(`${faNum(r.assigned)} ورزشکار دسته‌بندی شد.`); return refresh(); }, onError: fail });
  const start = useMutation(run(() => startCompetition(id), 'مسابقه شروع شد.'));
  const finish = useMutation(run(() => finishCompetition(id), 'مسابقه پایان یافت.'));
  const publish = useMutation(run(() => publishResults(id), 'نتایج منتشر شد.'));
  const addRef = useMutation({ mutationFn: () => addReferee(id, mobile), onSuccess: () => { setMobile(''); return refresh(); }, onError: fail });
  const delRef = useMutation({ mutationFn: (uid: string) => removeReferee(id, uid), onSuccess: refresh, onError: fail });

  if (q.isLoading) return <Skeleton className="h-72 rounded-card" />;
  if (q.isError || !c) return <p className="text-sm text-danger">{(q.error as Error | null)?.message ?? 'مسابقه پیدا نشد.'}</p>;
  const st = c.status;
  const editable = st === 'draft' || st === 'rejected' || st === 'registration_open';
  const unweighed = (regs.data?.items ?? []).filter((r) => r.status === 'registered' && r.weighedWeight === undefined).length;
  const actions: ReactNode[] = [];
  if (editable) actions.push(<Button key="edit" asChild variant="outline"><Link to={`${base}/competitions/${id}/edit`}>ویرایش</Link></Button>);
  if (st === 'draft' || st === 'rejected') actions.push(<Button key="submit" disabled={submit.isPending} onClick={() => submit.mutate()}>ارسال برای تأیید</Button>);
  if (isAdmin && st === 'pending_approval') {
    actions.push(<Button key="approve" disabled={approve.isPending} onClick={() => approve.mutate()}>تأیید و انتشار</Button>);
    actions.push(<Button key="reject" variant="outline" onClick={() => setReasonFor('reject')}>رد</Button>);
  }
  if (st === 'registration_open') actions.push(<Confirm key="close" label="بستن ثبت‌نام" text="ثبت‌نام بسته شود؟" onConfirm={() => close.mutate()} />);
  if (st === 'registration_closed' || st === 'brackets_generated') actions.push(<Button key="gen" disabled={generate.isPending} onClick={() => generate.mutate()}>{st === 'registration_closed' ? 'تولید جدول' : 'تولید مجدد جدول'}</Button>);
  if (st === 'brackets_generated') actions.push(<Confirm key="start" label="شروع مسابقه" text="با شروع، جدول‌ها قفل می‌شوند. ادامه می‌دهید؟" onConfirm={() => start.mutate()} />);
  if (st === 'in_progress') actions.push(<Confirm key="finish" label="پایان مسابقه" text="مسابقه پایان یابد؟" onConfirm={() => finish.mutate()} />);
  if ((st === 'finished' || st === 'in_progress') && !c.resultsPublished) actions.push(<Button key="pub" variant="outline" onClick={() => publish.mutate()}>انتشار نتایج</Button>);
  if (!['finished', 'cancelled', 'rejected'].includes(st)) actions.push(<Button key="cancel" variant="ghost" className="text-danger" onClick={() => setReasonFor('cancel')}>لغو مسابقه</Button>);

  return (
    <div className="space-y-5">
      <Link to={`${base}/competitions`} className="inline-flex items-center gap-1 text-sm font-bold text-primary"><ArrowRight className="size-4" aria-hidden="true" />{isAdmin ? 'همهٔ مسابقات' : 'مسابقات من'}</Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-[26px] leading-tight font-extrabold text-ink">{c.title}</h1>
        <CompetitionStatusPill status={st} />
      </div>
      <p className="text-sm text-ink-2">{faIsoDate(c.eventDate)} · {c.venue} · {c.organizerName} · هزینه: {c.fee === 0 ? 'رایگان' : faMoney(c.fee)} · {faNum(c.registeredCount)} از {faNum(c.capacity)} نفر</p>
      {st === 'rejected' && c.rejectionReason && <p role="status" className="rounded-control bg-danger/10 p-3 text-sm font-bold text-danger">دلیل رد: {c.rejectionReason}</p>}
      {st === 'pending_approval' && !isAdmin && <p role="status" className="rounded-control bg-warning/15 p-3 text-sm font-bold text-warning">در انتظار تأیید مدیر سکو.</p>}

      {(actions.length > 0 || reasonFor) && (
        <div className="flex flex-wrap items-center gap-2" aria-label="عملیات">
          {actions}
          {reasonFor === 'reject' && <ReasonBox label="ثبت رد" onSubmit={(r) => reject.mutate(r)} onClose={() => setReasonFor(undefined)} />}
          {reasonFor === 'cancel' && <ReasonBox label="لغو مسابقه و بازپرداخت" onSubmit={(r) => cancel.mutate(r)} onClose={() => setReasonFor(undefined)} />}
        </div>
      )}

      <details className="rounded-card border border-line bg-white p-4">
        <summary className="cursor-pointer text-[15px] font-extrabold text-ink">قوانین و دسته‌بندی‌ها</summary>
        <div className="mt-3"><CategoriesTable c={c} /></div>
      </details>

      {st !== 'draft' && st !== 'pending_approval' && st !== 'rejected' && (
        <>
          <div role="tablist" aria-label="بخش‌ها" className="flex gap-2 overflow-x-auto pb-1">
            {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className={chip(tab === t)} onClick={() => setTab(t)}>{TAB_LABEL[t]}</button>
            ))}
          </div>

          {tab === 'registrations' && (
            <section aria-label="ثبت‌نام‌ها" className="space-y-3">
              {!c.rules.autoCategorize && <Button variant="outline" disabled={categorize.isPending} onClick={() => categorize.mutate()}>اجرای دسته‌بندی</Button>}
              {c.rules.weighInRequired && regs.data && <p className="text-[13px] text-ink-2">وزن‌کشی‌نشده: {faNum(unweighed)} نفر</p>}
              {regs.isLoading ? <Skeleton className="h-32" /> : !regs.data?.items.length ? <p className="text-sm text-ink-2">هنوز ثبت‌نامی نیست.</p> : (
                <div className="overflow-x-auto rounded-control border border-line bg-white">
                  <table className="w-full text-[13px]">
                    <caption className="sr-only">فهرست ثبت‌نام‌ها</caption>
                    <thead className="bg-surface text-ink-2"><tr>{['ورزشکار', 'دسته', 'وزن اعلامی', 'وزن رسمی', 'وضعیت', ''].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
                    <tbody>{regs.data.items.map((r) => <RegistrationRow key={r.id} r={r} cid={id} canWeigh={['registration_open', 'registration_closed', 'brackets_generated'].includes(st)} />)}</tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {tab === 'brackets' && (
            <section aria-label="جدول‌ها" className="space-y-4">
              {st === 'registration_closed' && (
                <div>
                  <h2 className="mb-2 text-[15px] font-extrabold text-ink">پیش‌نمایش دسته‌بندی خودکار</h2>
                  {preview.isLoading ? <Skeleton className="h-24" /> : (
                    <div className="overflow-x-auto rounded-control border border-line bg-white">
                      <table className="w-full text-[13px]">
                        <caption className="sr-only">پیش‌نمایش جدول‌ها</caption>
                        <thead className="bg-surface text-ink-2"><tr>{['گروه', 'تعداد', 'جدول پیشنهادی', 'BYE', 'وضعیت'].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
                        <tbody>
                          {(preview.data ?? []).map((p) => (
                            <tr key={p.categoryId} className="border-t border-line">
                              <td className="p-2 font-bold text-ink">{p.categoryLabel}</td><td className="p-2">{faNum(p.athletes)}</td>
                              <td className="p-2">{FORMAT_LABEL[p.proposedFormat]} ({faNum(p.matches)} مسابقه)</td><td className="p-2">{faNum(p.byes)}</td><td className="p-2">{PREVIEW_STATUS[p.status]}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
              {cats.data && cats.data.length > 0 && st !== 'registration_closed' && !brackets.data?.length && <p className="text-[13px] text-ink-2">{faNum(cats.data.length)} دسته تعریف شده است؛ پس از بستن ثبت‌نام جدول تولید کنید.</p>}
              {brackets.isLoading ? <Skeleton className="h-40" /> : (
                <BracketsView
                  brackets={brackets.data ?? []}
                  empty="هنوز جدولی تولید نشده است."
                  action={(m) => <MatchEditor m={m} competitionId={id} started={st === 'in_progress' || st === 'finished'} finished={st === 'finished'} />}
                />
              )}
            </section>
          )}

          {tab === 'referees' && (
            <section aria-label="داوران" className="space-y-3">
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addRef.mutate(); }}>
                <Input aria-label="موبایل داور" dir="ltr" inputMode="numeric" placeholder="09123456789" className="h-11 max-w-xs text-start" value={mobile} onChange={(e) => setMobile(e.target.value)} />
                <Button type="submit" disabled={!mobile.trim() || addRef.isPending}>افزودن داور</Button>
              </form>
              <ul className="space-y-2">
                {(referees.data ?? []).map((r) => (
                  <li key={r.userId} className="flex items-center justify-between rounded-control border border-line bg-white px-3 py-2 text-sm">
                    <span className="font-bold text-ink">{r.name}{r.mobile ? <span className="ms-2 font-normal text-ink-2" dir="ltr">{r.mobile}</span> : null}</span>
                    <Button type="button" size="sm" variant="ghost" onClick={() => delRef.mutate(r.userId)}>حذف</Button>
                  </li>
                ))}
                {referees.data?.length === 0 && <li className="text-sm text-ink-2">داوری تعیین نشده است؛ برگزارکننده نیز می‌تواند نتیجه ثبت کند.</li>}
              </ul>
            </section>
          )}

          {tab === 'finance' && (
            <section aria-label="مالی" className="rounded-card border border-line bg-white p-4">
              {finance.isLoading || !finance.data ? <Skeleton className="h-24" /> : (
                <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  {([['ثبت‌نام‌های پرداخت‌شده', faNum(finance.data.registrations)], ['درآمد ناخالص', faMoney(finance.data.gross)], ['کارمزد سکو', faMoney(finance.data.commission)], ['سهم برگزارکننده', faMoney(finance.data.ownerAmount)], ['در انتظار تسویه', faMoney(finance.data.pending)], ['تسویه‌شده', faMoney(finance.data.settled)], ['بازپرداخت‌شده', faMoney(finance.data.refunded)]] as const).map(([k, v]) => (
                    <div key={k}><dt className="text-ink-2">{k}</dt><dd className="font-extrabold text-ink">{v}</dd></div>
                  ))}
                </dl>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
