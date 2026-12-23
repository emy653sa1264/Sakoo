import { categorize, GenderLabels, RegisterInput, SkillLevelLabels, SkillLevels, type CompetitionDto } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, CreditCard, TriangleAlert, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Field } from '@/components/auth/fields';
import { JalaliDateInput } from '@/components/common/JalaliDateInput';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { commerceKeys, fetchWallet } from '@/features/commerce/api';
import { goToGateway } from '@/features/commerce/redirect';
import { compKeys, fetchCompetition, faIsoDate, registerForCompetition } from '@/features/competitions/api';
import { familyKeys, fetchChildren } from '@/features/family/api';
import { useMyConsent } from '@/features/consent/api';
import { useAuth } from '@/lib/auth';
import { faMoney, faNum, parseFaNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { selectClass, WRAP } from './parts';

type PayWith = 'wallet' | 'gateway';

/** Pure eligibility preview (the API re-checks everything on submit). */
export function previewCategory(c: CompetitionDto, f: { birthDate: string; gender: string; weight: number; skill: string }) {
  if (!f.birthDate || !f.gender || !(f.weight > 0)) return undefined;
  return categorize(
    { birthDate: f.birthDate, gender: f.gender as 'male' | 'female', weight: f.weight, skillLevel: (f.skill || undefined) as never },
    { ageGroups: c.ageGroups, weightClasses: c.weightClasses, weightModel: c.rules.weightModel, genders: c.genders, splitBySkill: c.rules.splitBySkill, onDate: c.eventDate },
  );
}

/** /competitions/:id/register — eligibility preview, category, fee and payment (wallet or gateway). A parent registers a linked child. */
export default function RegisterPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const approved = (user?.roles ?? []).filter((r) => r.status === 'approved').map((r) => r.role);
  const isParent = user?.activeRole === 'parent' || (approved.includes('parent') && !approved.includes('student'));
  const comp = useQuery({ queryKey: compKeys.detail(id), queryFn: () => fetchCompetition(id) });
  const kids = useQuery({ queryKey: familyKeys.children, queryFn: fetchChildren, enabled: isParent });
  const wallet = useQuery({ queryKey: commerceKeys.wallet, queryFn: fetchWallet });

  const [athleteId, setAthleteId] = useState('');
  // The athlete's own birth date is known from the account; a parent enters the child's.
  const own = useMyConsent(!isParent).data?.birthDate ?? '';
  const [typed, setBirthDate] = useState<string>();
  const birthDate = typed ?? own;
  const [gender, setGender] = useState('');
  const [weight, setWeight] = useState('');
  const [skill, setSkill] = useState('');
  const [clubName, setClubName] = useState('');
  const [payWith, setPayWith] = useState<PayWith>('wallet');
  const [error, setError] = useState<string>();

  const c = comp.data;
  const w = parseFaNumber(weight);
  const preview = c ? previewCategory(c, { birthDate, gender, weight: w, skill }) : undefined;
  const balance = wallet.data?.balance ?? 0;
  const fee = c?.fee ?? 0;
  const short = payWith === 'wallet' && wallet.isSuccess && fee > 0 && balance < fee;

  const body = {
    ...(isParent ? { athleteId } : {}),
    birthDate,
    gender,
    declaredWeight: w,
    ...(c?.rules.splitBySkill && skill ? { skillLevel: skill } : {}),
    ...(clubName.trim() ? { clubName } : {}),
    payWith: fee === 0 ? 'wallet' : payWith,
  };
  const parsed = RegisterInput.safeParse(body);
  const ready = parsed.success && (!isParent || !!athleteId) && (!preview || preview.ok);

  const submit = useMutation({
    mutationFn: () => registerForCompetition(id, parsed.data!),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: compKeys.all });
      qc.invalidateQueries({ queryKey: commerceKeys.wallet });
      if (r.redirectUrl) return goToGateway(r.redirectUrl);
      toast.success('ثبت‌نام شما انجام شد؛ کارت دیجیتال صادر شد.');
      navigate('/competitions/cards');
    },
    onError: (e) => setError((e as Error).message),
  });

  if (comp.isLoading) return <div className={cn(WRAP, 'py-8')}><Skeleton className="h-72 rounded-card" /></div>;
  if (!c) return <div className={cn(WRAP, 'py-10')}><p className="text-sm text-danger">مسابقه پیدا نشد.</p></div>;

  const fieldErr = (path: string) => (birthDate || gender || weight ? parsed.error?.issues.find((i) => i.path[0] === path)?.message : undefined);
  return (
    <div className={cn(WRAP, 'max-w-xl py-6 sm:py-10')}>
      <Link to={`/competitions/${encodeURIComponent(id)}`} className="inline-flex items-center gap-1 text-sm font-bold text-primary">
        <ArrowRight className="size-4" aria-hidden="true" />
        بازگشت به مسابقه
      </Link>
      <h1 className="mt-3 text-[26px] font-extrabold text-ink">ثبت‌نام در مسابقه</h1>
      <section className="mt-4 rounded-card border border-line bg-white p-4" aria-label="خلاصهٔ مسابقه">
        <p className="text-[17px] font-extrabold text-ink">{c.title}</p>
        <p className="mt-1 text-sm text-ink-2">{faIsoDate(c.eventDate)} · {c.venue}</p>
      </section>

      {!c.registrationOpen ? (
        <p role="alert" className="mt-4 rounded-control bg-danger/10 p-3 text-sm font-bold text-danger">ثبت‌نام این مسابقه بسته است یا ظرفیت آن تکمیل شده است.</p>
      ) : (
        <form
          className="mt-4 space-y-4 rounded-card border border-line bg-white p-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(undefined);
            if (ready && !short) submit.mutate();
          }}
        >
          {isParent && (
            <Field label="فرزند" required hint={kids.isSuccess && !kids.data.length ? 'ابتدا یک فرزند را به حساب خود وصل کنید.' : undefined}>
              {(p) => (
                <select {...p} className={selectClass} value={athleteId} onChange={(e) => setAthleteId(e.target.value)}>
                  <option value="">انتخاب کنید</option>
                  {(kids.data ?? []).map((k) => (
                    <option key={k.id} value={k.id}>{k.name}</option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <Field label="تاریخ تولد" required error={fieldErr('birthDate')} hint="سال/ماه/روز، مثل ۱۳۹۲/۰۴/۰۷">
            {(p) => <JalaliDateInput {...p} years={[-90, 0]} value={birthDate} onChange={setBirthDate} />}
          </Field>
          <Field label="جنسیت" required>
            {(p) => (
              <select {...p} className={selectClass} value={gender} onChange={(e) => setGender(e.target.value)}>
                <option value="">انتخاب کنید</option>
                {c.genders.map((g) => (
                  <option key={g} value={g}>{GenderLabels[g]}</option>
                ))}
              </select>
            )}
          </Field>
          <Field label="وزن اعلامی (کیلوگرم)" required error={fieldErr('declaredWeight')} hint="وزن رسمی در وزن‌کشی تعیین می‌شود.">
            {(p) => <Input {...p} inputMode="decimal" className="h-12" value={weight} onChange={(e) => setWeight(e.target.value)} />}
          </Field>
          {c.rules.splitBySkill && (
            <Field label="سطح مهارت" optional>
              {(p) => (
                <select {...p} className={selectClass} value={skill} onChange={(e) => setSkill(e.target.value)}>
                  <option value="">انتخاب کنید</option>
                  {SkillLevels.map((s) => (
                    <option key={s} value={s}>{SkillLevelLabels[s]}</option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <Field label="نام باشگاه" optional>
            {(p) => <Input {...p} maxLength={80} className="h-12" value={clubName} onChange={(e) => setClubName(e.target.value)} />}
          </Field>

          {preview && (
            <div role="status" aria-label="پیش‌نمایش دسته" className={cn('flex items-start gap-2 rounded-control p-3 text-sm font-bold', preview.ok ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger')}>
              {preview.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
              <span>{preview.ok ? `دستهٔ شما: ${preview.category.label}` : preview.message}</span>
            </div>
          )}

          {fee > 0 && (
            <div>
              <h2 className="text-sm font-extrabold text-ink">روش پرداخت</h2>
              <div role="radiogroup" aria-label="روش پرداخت" className="mt-2 space-y-2">
                {(
                  [
                    ['wallet', 'کیف پول', Wallet, wallet.isSuccess ? `موجودی ${faMoney(balance)}` : ''],
                    ['gateway', 'درگاه بانکی (زیبال)', CreditCard, ''],
                  ] as const
                ).map(([v, label, Icon, sub]) => (
                  <button key={v} type="button" role="radio" aria-checked={payWith === v} onClick={() => { setPayWith(v); setError(undefined); }} className={cn('flex w-full items-center justify-between gap-3 rounded-card border-2 bg-white p-4 text-start', payWith === v ? 'border-primary' : 'border-line')}>
                    <span className="flex items-center gap-2 font-extrabold text-ink"><Icon className="size-4" aria-hidden="true" />{label}</span>
                    <span className="text-[13px] text-ink-2">{sub}</span>
                  </button>
                ))}
              </div>
              {short && <p className="mt-2 text-sm font-bold text-danger">موجودی کافی نیست؛ کیف پول را شارژ کنید یا از درگاه بانکی پرداخت کنید.</p>}
            </div>
          )}
          {error && <p role="alert" className="rounded-control bg-danger/10 p-3 text-sm font-bold text-danger">{error}</p>}
          <p className="text-[13px] leading-6 text-ink-2">پس از ثبت‌نام، تا پیش از پایان مهلت و تولید جدول می‌توانید لغو کنید و هزینه به کیف پول برمی‌گردد. ظرفیت: {faNum(c.capacity - c.registeredCount)} جای خالی.</p>
          <Button type="submit" size="lg" className="w-full" disabled={!ready || short || submit.isPending}>
            {fee === 0 ? 'ثبت‌نام رایگان' : `پرداخت ${faMoney(fee)} و ثبت‌نام`}
          </Button>
        </form>
      )}
    </div>
  );
}
