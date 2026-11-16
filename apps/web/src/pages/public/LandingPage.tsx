import type { ApplicantRole } from '@seko/shared';
import { Award, Building2, Clock3, ClipboardList, Heart, Network, Plus, ShieldCheck, Star, TrendingUp, User, type LucideIcon } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LogoMark } from '@/components/brand/Logo';
import { SkillArc } from '@/components/brand/SkillArc';
import { Button } from '@/components/ui/button';
import type { Page, PostSummaryDto, ProductDto } from '@/features/commerce/api';
import { StoredImage } from '@/features/commerce/ui';
import { api } from '@/lib/api';
import { faDate, faInt, faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

/*
 * Board 02. Stats and clubs are preview content. Products and posts come from the public shop and blog
 * endpoints (images via /public/files); the preview cards below show while they load or when empty.
 */

const WRAP = 'mx-auto w-full max-w-[1200px] px-4 sm:px-6';

const STATS = [
  { value: faInt(1240), label: 'مربی فعال' },
  { value: faInt(18600), label: 'هنرجو' },
  { value: faNum(31), label: 'استان' },
  { value: faNum(427), label: 'گواهی صادرشده' },
];

const ROLES: { role: ApplicantRole; title: string; text: string; icon: LucideIcon }[] = [
  { role: 'coach', title: 'مربی', text: 'کلاس، شاگرد، برنامهٔ تمرینی، حضور و غیاب، گزارش مالی و پیشرفت مهارت، همه در یک داشبورد.', icon: ClipboardList },
  { role: 'student', title: 'هنرجو', text: 'برنامهٔ تمرین، کلاس‌ها و پیشرفت هر مهارت را ببینید و نشان بگیرید.', icon: User },
  { role: 'parent', title: 'والدین', text: 'حضور، پیشرفت و پرداخت‌های فرزندتان را ساده و شفاف دنبال کنید.', icon: Heart },
  { role: 'club_manager', title: 'مدیر باشگاه', text: 'مربیان، کلاس‌ها، ثبت‌نام‌ها و درآمد باشگاه را یکجا مدیریت کنید.', icon: Building2 },
  { role: 'legal_entity', title: 'اشخاص حقوقی', text: 'هیئت‌ها و سازمان‌ها گزارش عملکرد و دسترسی کنترل‌شده می‌گیرند.', icon: Network },
];

const STEPS = [
  { title: 'نقش خود را انتخاب کنید', text: 'مربی، هنرجو، والدین، مدیر باشگاه یا شخص حقوقی؛ فقط فرم مخصوص شما باز می‌شود.' },
  { title: 'مدارک را بارگذاری کنید', text: 'عکس ۳×۴ و مدرک مرتبط با نقش، با راهنمای قالب و حجم مجاز.' },
  { title: 'تأیید مدیر سِکو', text: 'وضعیت درخواست همیشه پیداست. اگر نقصی باشد، همان بخش را اصلاح می‌کنید.' },
  { title: 'داشبورد شما آماده است', text: 'با یک راهنمای کوتاه، اولین کلاس یا اولین تمرین را شروع کنید.' },
];

const SOON_CLUBS = [
  { title: 'کلوب پومسه طلایی', text: 'اجرای کامل پومسه‌های تکواندو با داوری استاندارد.' },
  { title: 'کلوب تالو ووشو', text: 'فرم‌های ووشو در سطح مسابقات با بازبینی ویدیویی.' },
];

const PRODUCTS: { name: string; price: number; tag?: { text: string; tone: string }; bg: string; art: ReactNode }[] = [
  {
    name: 'کمربند مشکی تکواندو گلدوزی‌شده',
    price: 380_000,
    tag: { text: 'موجود', tone: 'bg-success-50 text-success' },
    bg: 'bg-primary-50',
    art: (
      <svg viewBox="0 0 120 60" className="w-28" aria-hidden="true">
        <rect x="4" y="22" width="112" height="14" rx="2" fill="#121A4A" />
        <path d="M52 20h16v18H52z" fill="#3A47E8" />
        <path d="M54 36l-8 20h10l4-12 4 12h10l-8-20z" fill="#121A4A" />
      </svg>
    ),
  },
  {
    name: 'دوبوک تمرینی نخی سایز ۱۵۰',
    price: 1_250_000,
    bg: 'bg-saffron-50',
    art: (
      <svg viewBox="0 0 80 80" className="w-20" aria-hidden="true">
        <path d="M24 8h32l16 14-8 10-6-4v44H22V28l-6 4-8-10z" fill="#fff" stroke="#121A4A" strokeWidth="4" strokeLinejoin="round" />
        <path d="M30 8l10 18 10-18" fill="none" stroke="#121A4A" strokeWidth="4" strokeLinejoin="round" />
        <rect x="22" y="44" width="36" height="6" fill="#E8A317" />
      </svg>
    ),
  },
  {
    name: 'محافظ بدن هوگو استاندارد WT',
    price: 2_100_000,
    bg: 'bg-success-50',
    art: (
      <svg viewBox="0 0 80 80" className="w-20" aria-hidden="true">
        <path d="M14 14q26-8 52 0l-4 46q-22 12-44 0z" fill="#12A07B" />
        <path d="M24 30h32M24 40h32" stroke="#E3F6EF" strokeWidth="4" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: 'بند کشش و انعطاف‌پذیری',
    price: 290_000,
    tag: { text: `${faNum(2)} عدد باقی‌مانده`, tone: 'bg-danger-50 text-danger' },
    bg: 'bg-surface',
    art: (
      <svg viewBox="0 0 120 40" className="w-28" aria-hidden="true">
        <rect x="6" y="8" width="108" height="24" rx="12" fill="#121A4A" />
        <rect x="16" y="14" width="88" height="12" rx="6" fill="#3A47E8" />
        <circle cx="60" cy="20" r="4" fill="#E8A317" />
      </svg>
    ),
  },
];

const POSTS: { title: string; meta: string; tag: string; tagTone: string; bg: string; art: ReactNode; wide?: boolean }[] = [
  {
    title: 'رسیدن به اسپلیت ۱۸۰ درجه در ۱۲ هفته؛ برنامهٔ مرحله‌به‌مرحله',
    meta: '۸ دقیقه مطالعه · ۲۲ آبان ۱۴۰۵',
    tag: 'آموزش',
    tagTone: 'bg-white text-primary',
    bg: 'bg-navy',
    wide: true,
    art: (
      <svg viewBox="0 0 320 150" className="absolute inset-x-6 bottom-0 h-[85%] w-[calc(100%-48px)]" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
        <path d="M30 150 A130 130 0 0 1 290 150" fill="none" stroke="#3A47E8" strokeWidth="18" strokeLinecap="round" />
        <path d="M30 150 A130 130 0 0 1 215 32" fill="none" stroke="#E8A317" strokeWidth="18" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    title: 'گرم‌کردن درست قبل از تمرین کشش',
    meta: '۵ دقیقه مطالعه · ۱۸ آبان ۱۴۰۵',
    tag: 'سلامت',
    tagTone: 'text-success',
    bg: 'bg-success-50',
    art: (
      <svg viewBox="0 0 140 100" className="w-36" aria-hidden="true">
        {[
          [10, 50],
          [42, 22],
          [74, 36],
          [106, 0],
        ].map(([x, y]) => (
          <rect key={x} x={x} y={y} width="22" height={100 - y} rx="3" fill="#2BAE96" />
        ))}
      </svg>
    ),
  },
  {
    title: 'اولین گروه اعضای کلوب ۱۸۰ درجه‌ای‌ها معرفی شدند',
    meta: '۳ دقیقه مطالعه · ۱۰ آبان ۱۴۰۵',
    tag: 'خبر سکو',
    tagTone: 'text-[#9A6400]',
    bg: 'bg-saffron-50',
    art: (
      <span className="grid size-24 place-items-center rounded-full bg-saffron text-2xl font-black text-ink" aria-hidden="true">
        {faNum(180)}°
      </span>
    ),
  },
];

function SectionHead({ id, title, text, action }: { id: string; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-xl">
        <h2 id={id} className="text-[28px] leading-tight font-extrabold text-ink sm:text-[34px]">
          {title}
        </h2>
        <p className="mt-3 text-[15px] leading-7 text-ink-2">{text}</p>
      </div>
      {action}
    </div>
  );
}

function OutlineLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Button asChild variant="outline" size="sm" className="h-10 self-start px-4 sm:self-auto">
      <Link to={to}>{children}</Link>
    </Button>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden bg-navy text-white">
      <svg aria-hidden="true" className="pointer-events-none absolute -bottom-40 left-[-120px] h-[620px] w-[620px] opacity-60" viewBox="0 0 620 620">
        <circle cx="310" cy="310" r="300" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1.5" />
        <circle cx="310" cy="310" r="210" fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="1.5" strokeDasharray="4 6" />
      </svg>
      <div className={cn(WRAP, 'relative grid items-center gap-12 py-14 lg:grid-cols-[1.1fr_1fr] lg:py-[72px]')}>
        <div>
          <p className="inline-flex items-center gap-2 rounded-pill border border-white/15 bg-white/5 py-1.5 ps-1.5 pe-4 text-[13px] font-bold">
            <span className="rounded-pill bg-saffron px-2.5 py-0.5 text-ink">تازه</span>
            کلوب ۱۸۰ درجه‌ای‌ها عضو می‌پذیرد
          </p>
          <h1 id="hero-title" className="mt-6 text-[38px] leading-[1.25] font-black sm:text-[52px] lg:text-[58px]">
            تمرین، حضور و پیشرفت{' '}
            <br className="hidden sm:block" />
            همه در یک سِکو
          </h1>
          <p className="mt-6 max-w-[480px] text-[15px] leading-8 text-white/75 sm:text-base sm:leading-9">
            مربی کلاس‌ها و شاگردانش را مدیریت می‌کند، هنرجو پیشرفتش را درجه به درجه می‌بیند و والدین در جریان می‌مانند.
            دستاوردهای واقعی هم گواهی رسمی و قابل استعلام می‌گیرند.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild className="h-12 bg-white px-6 text-primary hover:bg-white/90">
              <Link to="/register">ثبت‌نام رایگان</Link>
            </Button>
            <Button asChild variant="outline" className="h-12 border-white/20 bg-white/5 px-6 text-white hover:bg-white/10 hover:text-white">
              <Link to="/professional-clubs">مشاهدهٔ کلوب‌های حرفه‌ای</Link>
            </Button>
          </div>
          <dl className="mt-12 grid max-w-xl grid-cols-2 gap-6 sm:grid-cols-4">
            {STATS.map((s) => (
              <div key={s.label} className="flex flex-col-reverse gap-1">
                <dt className="text-[13px] text-white/60">{s.label}</dt>
                <dd className="text-[28px] leading-none font-black">{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <HeroVisual />
      </div>
    </section>
  );
}

/** Product preview: student progress card + floating badge and certificate (board 02 hero art). */
function HeroVisual() {
  return (
    <div aria-hidden="true" className="relative mx-auto w-full max-w-[460px] pb-16 lg:me-0 lg:ms-auto lg:pb-20">
      <div className="relative z-10 me-auto w-[86%] rounded-[28px] bg-white p-5 text-ink shadow-[0_30px_60px_-20px_rgba(0,0,0,0.5)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="size-11 rounded-full bg-gradient-to-b from-[#B9BEF8] to-[#7C86F0]" />
            <div>
              <p className="text-[15px] font-bold">سارا محمدی</p>
              <p className="text-xs text-ink-2">تکواندو · کمربند آبی</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-pill bg-success-50 px-2.5 py-1 text-xs font-bold text-success">
            <TrendingUp className="size-3.5" />
            ٪۵ این هفته
          </span>
        </div>
        <div className="mt-4 flex flex-col items-center rounded-[20px] bg-surface px-4 pt-4 pb-5">
          <p className="mb-3 text-sm font-bold">اسپلیت ۱۸۰ درجه</p>
          <SkillArc value={82} size={190} sublabel="۱۴۸ از ۱۸۰ درجه" />
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            ['٪۹۴', 'حضور'],
            ['۶', 'نشان'],
            ['۳', 'جلسه تا آزمون'],
          ].map(([v, l]) => (
            <div key={l} className="rounded-[14px] bg-surface py-3">
              <p className="text-base font-black">{v}</p>
              <p className="mt-1 text-[11px] text-ink-2">{l}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="absolute top-[92px] -left-4 z-20 hidden items-center gap-3 rounded-[18px] bg-white p-3 pe-4 text-ink shadow-card sm:flex">
        <span className="grid size-10 place-items-center rounded-control bg-primary-50 text-primary">
          <Award className="size-5" />
        </span>
        <span>
          <span className="block text-sm font-bold">نشان جدید</span>
          <span className="block text-xs text-ink-2">پومسه ۴، کامل شد</span>
        </span>
      </div>

      <div className="absolute bottom-0 left-[-12px] z-20 w-[62%] -rotate-[4deg] rounded-[20px] border border-saffron/30 bg-gradient-to-br from-white to-saffron-50 p-4 text-ink shadow-[0_20px_40px_-16px_rgba(0,0,0,0.45)]">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-sm font-black">
            <LogoMark width={22} />
            سِکو
          </span>
          <span className="inline-flex items-center gap-1 rounded-pill bg-saffron-50 px-2 py-0.5 text-[11px] font-bold text-[#9A6400]">
            <ShieldCheck className="size-3" />
            تأییدشده
          </span>
        </div>
        <p className="mt-3 text-[15px] font-black sm:text-base">گواهی کلوب ۱۸۰ درجه‌ای‌ها</p>
        <p className="mt-1 text-[11px] text-ink-2">
          شمارهٔ گواهی{' '}
          <span dir="ltr" className="font-bold text-ink">
            SK-180-0427
          </span>
        </p>
      </div>
    </div>
  );
}

function Roles() {
  const [first, ...rest] = ROLES;
  return (
    <section aria-labelledby="roles-title" className="py-16 sm:py-24">
      <div className={WRAP}>
        <SectionHead
          id="roles-title"
          title="یک پلتفرم، پنج نقش"
          text="هرکس بعد از ورود فقط چیزی را می‌بیند که به کارش می‌آید. مربی ابزار مدیریت می‌گیرد، والدین گزارش ساده."
        />
        <div className="mt-10 grid gap-4 lg:grid-cols-[1.08fr_2fr]">
          <Link
            to={`/register?role=${first.role}`}
            className="group flex flex-col rounded-[24px] bg-primary p-6 text-white transition-transform hover:-translate-y-0.5 sm:p-7"
          >
            <span className="grid size-11 place-items-center rounded-control bg-white/15">
              <first.icon className="size-5" aria-hidden="true" />
            </span>
            <span className="mt-5 text-2xl font-extrabold">{first.title}</span>
            <span className="mt-3 text-sm leading-7 text-white/80">{first.text}</span>
            <span className="mt-8 flex items-center gap-4 rounded-[18px] bg-white/10 p-4 lg:mt-auto">
              <span className="flex-1">
                <span className="block text-xs text-white/70">میانگین زمان ثبت حضور و غیاب</span>
                <span className="mt-1 block text-xl font-extrabold">کمتر از ۳۰ ثانیه</span>
              </span>
              <Clock3 className="size-6 text-white/80" aria-hidden="true" />
            </span>
          </Link>
          <div className="grid gap-4 sm:grid-cols-2">
            {rest.map((r) => (
              <Link
                key={r.role}
                to={`/register?role=${r.role}`}
                className="group rounded-[24px] border border-line bg-surface p-6 transition-colors hover:border-primary/40 hover:bg-white"
              >
                <span className="grid size-11 place-items-center rounded-control border border-line bg-white text-primary">
                  <r.icon className="size-5" aria-hidden="true" />
                </span>
                <span className="mt-5 block text-xl font-extrabold text-ink">{r.title}</span>
                <span className="mt-2 block text-sm leading-7 text-ink-2">{r.text}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section aria-labelledby="how-title" className="border-y border-line bg-surface py-16 sm:py-24">
      <div className={WRAP}>
        <SectionHead id="how-title" title="سِکو چطور کار می‌کند؟" text="از ثبت‌نام تا اولین جلسه، چهار قدم." />
        <ol className="mt-12 grid gap-8 md:grid-cols-4 md:gap-6">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative flex gap-4 md:block">
              {i < STEPS.length - 1 && (
                <span
                  aria-hidden="true"
                  className="absolute top-14 bottom-[-28px] start-6 border-s-2 border-dashed border-primary/60 md:top-6 md:bottom-auto md:start-14 md:end-[-24px] md:border-s-0 md:border-t-2"
                />
              )}
              <span
                className={cn(
                  'relative grid size-12 shrink-0 place-items-center rounded-full border-2 border-primary text-lg font-black',
                  i === 0 ? 'bg-primary text-white' : 'bg-white text-primary',
                )}
              >
                {faNum(i + 1)}
              </span>
              <span className="md:mt-6 md:block">
                <span className="block text-lg font-extrabold text-ink">{s.title}</span>
                <span className="mt-2 block text-sm leading-7 text-ink-2">{s.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Clubs() {
  return (
    <section aria-labelledby="clubs-title" className="py-16 sm:py-24">
      <div className={WRAP}>
        <SectionHead
          id="clubs-title"
          title="کلوب حرفه‌ای‌ها"
          text="دستاوردی که بازبینی می‌شود، شماره می‌گیرد و هرکسی می‌تواند اصالتش را استعلام کند."
          action={<OutlineLink to="/professional-clubs">همهٔ کلوب‌ها</OutlineLink>}
        />
        <div className="mt-10 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <article className="relative overflow-hidden rounded-[24px] bg-navy p-6 text-white sm:p-8">
            {/* Board 02: a large «۱۸۰°» watermark fills the card's far (left) side. */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-14 -left-6 text-[200px] leading-none font-black text-white/[0.05] sm:text-[300px]"
            >
              {faNum(180)}°
            </span>
            <div className="relative">
              <span className="inline-flex items-center gap-1 rounded-pill bg-saffron-50 px-2.5 py-1 text-xs font-bold text-[#9A6400]">
                <Star className="size-3.5" aria-hidden="true" />
                اولین کلوب سکو
              </span>
              <h3 className="mt-4 text-[28px] font-black sm:text-[36px]">کلوب ۱۸۰ درجه‌ای‌ها</h3>
              <p className="mt-3 max-w-md text-sm leading-8 text-white/75 sm:text-[15px]">
                برای کسانی که اسپلیت کامل ۱۸۰ درجه را اجرا می‌کنند. ویدیوی خود را ارسال کنید؛ تیم داوری سکو بررسی می‌کند و در صورت
                تأیید، گواهی رسمی با کد QR صادر می‌شود.
              </p>
              {/* Stats (label above value) then the two buttons, both at the start edge — board 02. */}
              <dl className="mt-6 flex flex-wrap gap-x-6 gap-y-4">
                {[
                  ['حق عضویت', faMoney(490_000)],
                  ['زمان بررسی', 'تا ۷ روز کاری'],
                  ['عضو تأییدشده', `${faNum(427)} نفر`],
                ].map(([l, v]) => (
                  <div key={l} className="flex flex-col gap-1">
                    <dt className="text-xs text-white/60">{l}</dt>
                    <dd className="text-lg font-extrabold">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button asChild size="sm" className="h-10 bg-saffron px-4 text-ink hover:bg-saffron/90">
                  <Link to="/professional-clubs">عضویت در کلوب</Link>
                </Button>
                <Button asChild variant="outline" size="sm" className="h-10 border-white/20 bg-white/5 text-white hover:bg-white/10 hover:text-white">
                  <Link to="/professional-clubs">شرایط ضبط ویدیو</Link>
                </Button>
              </div>
            </div>
          </article>
          <div className="grid gap-4">
            {SOON_CLUBS.map((c) => (
              <article key={c.title} className="rounded-[24px] border border-line bg-surface p-6">
                <span className="inline-flex items-center gap-1 rounded-pill border border-line bg-white px-2.5 py-0.5 text-xs text-ink-2">
                  <Clock3 className="size-3" aria-hidden="true" />
                  به‌زودی
                </span>
                <h3 className="mt-3 text-xl font-extrabold text-ink">{c.title}</h3>
                <p className="mt-2 text-sm text-ink-2">{c.text}</p>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

const useLatest = <T,>(key: string, path: string, limit: number) =>
  useQuery({
    queryKey: ['landing', key],
    queryFn: () => api<Page<T>>(path, { query: { limit } }),
    retry: false,
    staleTime: 60_000,
  }).data?.items ?? [];

function LiveProduct({ p }: { p: ProductDto }) {
  return (
    <li>
      <StoredImage fileId={p.imageFileIds[0]} seed={p.title} alt={p.title} className="aspect-[1.6] rounded-[20px]">
        <span className={cn('absolute top-3 end-3 rounded-pill px-2 py-0.5 text-[11px] font-bold', p.inStock ? 'bg-success-50 text-success' : 'bg-danger-50 text-danger')}>
          {p.inStock ? 'موجود' : 'ناموجود'}
        </span>
      </StoredImage>
      <h3 className="mt-3 text-sm font-bold text-ink">{p.title}</h3>
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-sm font-extrabold text-ink sm:text-base">{faMoney(p.price)}</span>
        <Button asChild variant="outline" size="sm" className="h-9 px-3">
          <Link to={`/shop/${encodeURIComponent(p.slug)}`} aria-label={`افزودن ${p.title} به سبد`}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            سبد
          </Link>
        </Button>
      </div>
    </li>
  );
}

function Shop() {
  const live = useLatest<ProductDto>('products', '/shop/products', 4);
  return (
    <section aria-labelledby="shop-title" className="pb-16 sm:pb-24">
      <div className={WRAP}>
        <SectionHead
          id="shop-title"
          title="فروشگاه سِکو"
          text="تجهیزات استاندارد، با ارسال به سراسر ایران."
          action={<OutlineLink to="/shop">ورود به فروشگاه</OutlineLink>}
        />
        <ul className="mt-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {live.length > 0 && live.map((p) => <LiveProduct key={p.id} p={p} />)}
          {live.length === 0 &&
            PRODUCTS.map((p) => (
            <li key={p.name}>
              <div className={cn('relative grid aspect-[1.6] place-items-center rounded-[20px]', p.bg)}>
                {p.tag && <span className={cn('absolute top-3 end-3 rounded-pill px-2 py-0.5 text-[11px] font-bold', p.tag.tone)}>{p.tag.text}</span>}
                {p.art}
              </div>
              <h3 className="mt-3 text-sm font-bold text-ink">{p.name}</h3>
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-ink sm:text-base">{faMoney(p.price)}</span>
                <Button asChild variant="outline" size="sm" className="h-9 px-3">
                  <Link to="/shop" aria-label={`افزودن ${p.name} به سبد`}>
                    <Plus data-icon="inline-start" aria-hidden="true" />
                    سبد
                  </Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function LivePost({ p }: { p: PostSummaryDto }) {
  return (
    <li>
      <Link to={`/blog/${encodeURIComponent(p.slug)}`} className="group block">
        <StoredImage fileId={p.coverFileId} seed={p.title} alt={p.title} className="aspect-[1.75] rounded-[20px]">
          {p.category && <span className="absolute top-3 end-3 z-10 rounded-pill bg-white px-2.5 py-0.5 text-xs font-bold text-primary">{p.category}</span>}
        </StoredImage>
        <h3 className="mt-4 text-[17px] leading-7 font-extrabold text-ink group-hover:text-primary">{p.title}</h3>
        {p.publishedAt && <p className="mt-2 text-xs text-ink-2">{faDate(p.publishedAt)}</p>}
      </Link>
    </li>
  );
}

function Blog() {
  const live = useLatest<PostSummaryDto>('posts', '/blog/posts', 3);
  return (
    <section aria-labelledby="blog-title" className="pb-16 sm:pb-24">
      <div className={WRAP}>
        <SectionHead
          id="blog-title"
          title="تازه‌های بلاگ"
          text="آموزش، سلامت ورزشی و اخبار سکو."
          action={<OutlineLink to="/blog">همهٔ مطالب</OutlineLink>}
        />
        <ul className="mt-10 grid gap-6 md:grid-cols-[1.3fr_1fr_1fr]">
          {live.length > 0 && live.map((p) => <LivePost key={p.id} p={p} />)}
          {live.length === 0 &&
            POSTS.map((p) => (
            <li key={p.title}>
              <Link to="/blog" className="group block">
                <div className={cn('relative grid aspect-[1.75] place-items-center overflow-hidden rounded-[20px]', p.bg)}>
                  <span className={cn('absolute top-3 end-3 z-10 rounded-pill px-2.5 py-0.5 text-xs font-bold', p.tagTone)}>{p.tag}</span>
                  {p.art}
                </div>
                <h3 className="mt-4 text-[17px] leading-7 font-extrabold text-ink group-hover:text-primary">{p.title}</h3>
                <p className="mt-2 text-xs text-ink-2">{p.meta}</p>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section aria-labelledby="cta-title" className="pb-16 sm:pb-24">
      <div className={WRAP}>
        <div className="relative overflow-hidden rounded-[28px] bg-primary px-6 py-10 text-white sm:px-12 sm:py-14">
          <svg aria-hidden="true" viewBox="0 0 400 200" className="pointer-events-none absolute -bottom-24 left-6 w-[340px] opacity-20">
            <path d="M20 200 A180 180 0 0 1 380 200" fill="none" stroke="white" strokeWidth="26" />
          </svg>
          <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 id="cta-title" className="text-[28px] leading-tight font-black sm:text-[36px]">
                اولین قدم را همین امروز بردارید
              </h2>
              <p className="mt-3 text-sm text-white/80 sm:text-base">ثبت‌نام حدود ۵ دقیقه طول می‌کشد. بعد از تأیید، داشبورد شما فعال می‌شود.</p>
            </div>
            <div className="flex shrink-0 gap-3">
              <Button asChild className="h-12 bg-white px-6 text-primary hover:bg-white/90">
                <Link to="/register">ثبت‌نام در سکو</Link>
              </Button>
              <Button asChild variant="outline" className="h-12 border-white/30 bg-transparent px-5 text-white hover:bg-white/10 hover:text-white">
                <Link to="/login">ورود</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/** `/` — public landing (board 02). */
export function LandingPage() {
  return (
    <>
      <Hero />
      <Roles />
      <HowItWorks />
      <Clubs />
      <Shop />
      <Blog />
      <FinalCta />
    </>
  );
}

