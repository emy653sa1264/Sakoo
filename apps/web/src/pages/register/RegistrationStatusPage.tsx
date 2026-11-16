import { RoleLabels, type RegistrationStatus } from '@seko/shared';
import { CheckCircle2, ClipboardList, Clock3, FileWarning, Info, Plus, XCircle, type LucideIcon } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { AuthShell } from '@/components/auth/AuthShell';
import { FormAlert } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/lib/auth';
import { faDate, faNum, faTime } from '@/lib/format';
import { ROLE_BASE } from '@/lib/nav';
import { useMyApplications, type ApplicationDto } from '@/lib/queries';
import { ROLE_ORDER } from '@/lib/registration';
import { cn } from '@/lib/utils';
import { blockedRoles } from './RegistrationWizard';

const HEAD: Record<RegistrationStatus, { title: string; text: string; icon: LucideIcon; tone: string }> = {
  pending: {
    title: 'درخواست شما ارسال شد',
    text: 'بررسی معمولاً تا ۴۸ ساعت کاری طول می‌کشد. نتیجه با پیامک و اعلان به شما خبر داده می‌شود.',
    icon: Clock3,
    tone: 'bg-warning-50 text-warning',
  },
  correction_required: {
    title: 'درخواست شما نیاز به اصلاح دارد',
    text: 'فقط بخش‌هایی که کارشناس مشخص کرده را اصلاح کنید؛ بقیهٔ اطلاعات تأیید شده است.',
    icon: FileWarning,
    tone: 'bg-primary-50 text-primary',
  },
  approved: {
    title: 'درخواست شما تأیید شد',
    text: 'پنل شما فعال است و می‌توانید از همهٔ امکانات این نقش استفاده کنید.',
    icon: CheckCircle2,
    tone: 'bg-success-50 text-success',
  },
  rejected: {
    title: 'درخواست شما رد شد',
    text: 'می‌توانید با اطلاعات و مدارک درست، درخواست تازه‌ای ثبت کنید.',
    icon: XCircle,
    tone: 'bg-danger-50 text-danger',
  },
};

const when = (d: string) => `${faDate(d)} · ساعت ${faTime(d)}`;

type TState = 'done' | 'current' | 'upcoming' | 'failed';
interface TStep {
  title: string;
  sub: string;
  state: TState;
}

function timeline(a: ApplicationDto): TStep[] {
  const role = RoleLabels[a.role];
  const code = `کد پیگیری ${faNum(a.trackingCode)}`;
  const review: TStep =
    a.status === 'pending'
      ? { title: 'بررسی مدارک توسط مدیر سکو', sub: `در حال انجام · ${code}`, state: 'current' }
      : a.status === 'correction_required'
        ? { title: 'بررسی مدارک توسط مدیر سکو', sub: `منتظر اصلاح شما · ${code}`, state: 'current' }
        : { title: 'بررسی مدارک توسط مدیر سکو', sub: `${a.decidedAt ? when(a.decidedAt) : 'انجام شد'} · ${code}`, state: 'done' };
  const last: TStep =
    a.status === 'approved'
      ? { title: `فعال شدن پنل ${role}`, sub: 'پنل شما فعال است', state: 'done' }
      : a.status === 'rejected'
        ? { title: 'درخواست رد شد', sub: a.decidedAt ? when(a.decidedAt) : '', state: 'failed' }
        : { title: `فعال شدن پنل ${role}`, sub: 'پس از تأیید', state: 'upcoming' };
  return [{ title: 'درخواست ارسال شد', sub: when(a.submittedAt), state: 'done' }, review, last];
}

const DOT: Record<TState, string> = {
  done: 'border-success bg-success',
  current: 'border-[#C98500] bg-white ring-4 ring-saffron-50',
  upcoming: 'border-line bg-white',
  failed: 'border-danger bg-danger',
};

function Timeline({ steps }: { steps: TStep[] }) {
  return (
    <ol className="mt-6 space-y-0">
      {steps.map((s, i) => (
        <li key={s.title} data-state={s.state} className="relative flex gap-3 pb-6 last:pb-0">
          {i < steps.length - 1 && (
            <span aria-hidden="true" className={cn('absolute start-[9px] top-6 bottom-0 w-0.5', s.state === 'done' ? 'bg-success' : 'bg-line')} />
          )}
          <span aria-hidden="true" className={cn('relative mt-0.5 size-5 shrink-0 rounded-full border-[3px]', DOT[s.state])} />
          <span className="min-w-0">
            <span className={cn('block text-sm font-bold', s.state === 'upcoming' ? 'text-ink-2' : s.state === 'failed' ? 'text-danger' : 'text-ink')}>
              {s.title}
            </span>
            {s.sub && <span className="mt-1 block text-[13px] text-ink-2">{s.sub}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

function ApplicationCard({ a }: { a: ApplicationDto }) {
  const head = HEAD[a.status];
  const titleId = `app-${a.id}-title`;
  let action: ReactNode = null;
  if (a.status === 'correction_required')
    action = (
      <Button asChild className="w-full">
        <Link to={`/register/fix/${a.id}`}>اصلاح درخواست</Link>
      </Button>
    );
  else if (a.status === 'approved')
    action = (
      <Button asChild className="w-full">
        <Link to={ROLE_BASE[a.role]}>{`ورود به پنل ${RoleLabels[a.role]}`}</Link>
      </Button>
    );
  else if (a.status === 'rejected')
    action = (
      <Button asChild variant="outline" className="w-full">
        <Link to={`/register?role=${a.role}`}>ثبت درخواست جدید</Link>
      </Button>
    );

  return (
    <article aria-labelledby={titleId} className="rounded-card border border-line bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <span className={cn('grid size-16 place-items-center rounded-[18px]', head.tone)}>
          <head.icon className="size-7" aria-hidden="true" />
        </span>
        <span className="rounded-pill bg-surface px-3 py-1 text-xs font-bold text-ink-2">{RoleLabels[a.role]}</span>
      </div>
      <StatusBadge status={a.status} className="mt-5" />
      <h2 id={titleId} className="mt-3 text-[22px] font-extrabold text-ink">
        {head.title}
      </h2>
      <p className="mt-2 text-sm leading-7 text-ink-2">{head.text}</p>
      {a.adminMessage && (a.status === 'correction_required' || a.status === 'rejected') && (
        <div className="mt-4 rounded-card bg-primary-50 p-4">
          <p className="text-sm font-bold text-primary">پیام کارشناس سکو</p>
          <p className="mt-1.5 text-sm leading-7 text-ink">{a.adminMessage}</p>
        </div>
      )}
      <Timeline steps={timeline(a)} />
      {action && <div className="mt-6">{action}</div>}
    </article>
  );
}

/** `/register/status` (board 03 «وضعیت درخواست»): every application with a transparent timeline. */
export function RegistrationStatusPage() {
  const { user, refreshMe } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data, isLoading, isError, error } = useMyApplications();
  const newId = params.get('new');

  // Role statuses may have changed since sign-in (approval happens elsewhere).
  useEffect(() => {
    void refreshMe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const apps = [...(data ?? [])].sort((a, b) => (a.id === newId ? -1 : b.id === newId ? 1 : 0));
  const canAddRole = !!user && ROLE_ORDER.some((r) => !blockedRoles(user).has(r));

  return (
    <AuthShell title="وضعیت ثبت‌نام" tone="white" onBack={() => navigate('/')}>
      <div className="space-y-4 pt-2">
        {isLoading ? (
          <Skeleton className="h-96 rounded-card" />
        ) : isError ? (
          <FormAlert>{error.message}</FormAlert>
        ) : apps.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="هنوز درخواستی ثبت نکرده‌اید"
            description="نقش خود را انتخاب کنید و فرم کوتاه آن را پر کنید."
            action={
              <Button asChild>
                <Link to="/register">شروع ثبت‌نام</Link>
              </Button>
            }
          />
        ) : (
          apps.map((a) => <ApplicationCard key={a.id} a={a} />)
        )}

        {apps.length > 0 && canAddRole && (
          <Button asChild variant="outline" className="w-full">
            <Link to="/register">
              <Plus data-icon="inline-start" aria-hidden="true" />
              افزودن نقش دیگر
            </Link>
          </Button>
        )}

        {apps.some((a) => a.status === 'pending' || a.status === 'correction_required') && (
          <p className="flex items-start gap-2 rounded-card border border-line bg-surface p-4 text-[13px] leading-6 text-ink-2">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            تا زمان تأیید، می‌توانید پروفایل و فروشگاه را ببینید؛ امکانات نقش پس از تأیید باز می‌شود.
          </p>
        )}
      </div>
    </AuthShell>
  );
}
