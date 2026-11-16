import { Check, ClipboardList, Gauge, Loader2, Plus, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { LogoMark, Logo } from '@/components/brand/Logo';
import { SkillArc, arcPoint } from '@/components/brand/SkillArc';
import { EmptyState } from '@/components/common/EmptyState';
import { FileDrop, FilePreviewRow } from '@/components/common/FileDrop';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Stepper } from '@/components/common/Stepper';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { faNum, faPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

/* ---------- building blocks ---------- */

function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cn('min-w-0 rounded-card border border-line/60 bg-white', className)}>{children}</section>;
}

function SectionCard({ title, description, children, className }: { title: string; description: string; children: ReactNode; className?: string }) {
  return (
    <Card className={cn('p-6 sm:p-8 xl:p-9', className)}>
      <h2 className="text-h2 font-extrabold text-ink">{title}</h2>
      <p className="mt-2 text-[15px] leading-7 text-ink-2">{description}</p>
      <div className="mt-7">{children}</div>
    </Card>
  );
}

function SubLabel({ children }: { children: ReactNode }) {
  return <div className="mb-3 text-[13px] font-medium text-ink-2">{children}</div>;
}

/* ---------- row 1: identity ---------- */

function LogoTile({ label, className, labelClass, children }: { label: string; className?: string; labelClass?: string; children: ReactNode }) {
  return (
    <div className={cn('relative flex min-h-[117px] items-center justify-center rounded-card border border-line/60 bg-white p-5', className)}>
      {children}
      <span className={cn('absolute start-5 bottom-3.5 text-[13px] font-semibold text-ink-2', labelClass)}>{label}</span>
    </div>
  );
}

/** The «کمان، معیار سنجش است» illustration: solid progress, dotted remainder, saffron dot. */
function MeasureArc() {
  const cx = 50;
  const cy = 44;
  const r = 36;
  const s = arcPoint(cx, cy, r, 0);
  const p = arcPoint(cx, cy, r, 0.62);
  const e = arcPoint(cx, cy, r, 1);
  return (
    <svg width="100" height="54" viewBox="0 0 100 54" fill="none" aria-hidden="true" className="shrink-0">
      <path d={`M ${p.x} ${p.y} A ${r} ${r} 0 0 1 ${e.x} ${e.y}`} stroke="#3A47E8" strokeWidth="4.5" strokeLinecap="round" strokeDasharray="0.5 8.5" />
      <path d={`M ${s.x} ${s.y} A ${r} ${r} 0 0 1 ${p.x} ${p.y}`} stroke="#3A47E8" strokeWidth="4.5" strokeLinecap="round" />
      <line x1="2" y1="51" x2="98" y2="51" stroke="#121A4A" strokeWidth="4" strokeLinecap="round" />
      <circle cx={p.x} cy={p.y} r="5" fill="#E8A317" />
    </svg>
  );
}

function IdentityRow() {
  return (
    <div className="grid gap-5 lg:grid-cols-[1.26fr_1fr]">
      {/* hero */}
      <section className="relative isolate overflow-hidden rounded-card bg-navy p-7 text-white sm:p-10 xl:px-12 lg:min-h-[455px]">
        <svg className="absolute start-[48%] top-[88%] -z-10 size-[700px] translate-x-1/2 -translate-y-1/2" viewBox="0 0 700 700" fill="none" aria-hidden="true">
          <circle cx="350" cy="350" r="300" stroke="white" strokeOpacity="0.045" strokeWidth="80" />
          <circle cx="350" cy="350" r="170" stroke="#E8A317" strokeOpacity="0.6" strokeWidth="1.2" strokeDasharray="4 5" />
        </svg>
        <div className="flex items-start justify-between">
          <span className="grid size-[72px] place-items-center rounded-[18px] bg-white/10">
            <LogoMark variant="onDark" width={52} />
          </span>
          <span dir="ltr" className="pt-2 text-lg font-bold tracking-[0.5em] text-white/70">
            SEKO
          </span>
        </div>
        <div className="mt-14 lg:mt-20">
          <div className="text-[72px] leading-none font-black sm:text-[96px] xl:text-[112px]">سِکو</div>
          <p className="mt-6 max-w-[480px] text-lg leading-9 text-white/85 sm:text-[20px]">
            پلتفرم مدیریت ورزشی و ثبت دستاورد حرفه‌ای؛ برای مربیان، هنرجویان، باشگاه‌ها، والدین و سازمان‌ها.
          </p>
        </div>
      </section>

      {/* logo variants */}
      <div className="grid grid-cols-2 gap-5">
        <LogoTile label="نسخهٔ اصلی">
          <Logo size="md" className="-mt-3" />
        </LogoTile>
        <LogoTile label="روی رنگ برند" className="border-primary bg-primary" labelClass="text-white/80">
          <Logo size="md" variant="onPrimary" className="-mt-3" />
        </LogoTile>
        <LogoTile label="آیکون اپلیکیشن PWA" className="min-h-[145px] border-saffron-50 bg-[#FEF1D6]" labelClass="font-bold text-warning">
          <span className="-mt-2 grid size-[76px] place-items-center rounded-[20px] bg-white shadow-[0_6px_16px_-8px_rgb(18_26_74/0.25)]">
            <LogoMark variant="navy" width={56} />
          </span>
        </LogoTile>
        <LogoTile label="فاوآیکن و نوار ابزار" className="min-h-[145px]">
          <span className="absolute start-5 top-3.5 text-[13px] font-semibold text-ink-2">حداقل ۲۴ پیکسل</span>
          <LogoMark width={28} className="-mt-1" />
        </LogoTile>
        <Card className="col-span-2 flex items-center gap-5 p-6 sm:gap-8 sm:px-8 sm:py-7">
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-extrabold text-ink sm:text-[20px]">کمان، معیار سنجش است</h3>
            <p className="mt-2 text-sm leading-7 text-ink-2">
              هر مهارت روی یک کمان ۰ تا ۱۸۰ درجه نمایش داده می‌شود. نقطهٔ زعفرانی جایی است که هنرجو امروز ایستاده.
            </p>
          </div>
          <MeasureArc />
        </Card>
      </div>
    </div>
  );
}

/* ---------- row 2: color · type · progress ---------- */

const MAIN_COLORS = [
  { name: 'لاجوردی', role: 'اقدام اصلی', hex: '#3A47E8', cls: 'bg-primary' },
  { name: 'زعفرانی', role: 'نشان و گواهی', hex: '#E8A317', cls: 'bg-saffron' },
  { name: 'شب', role: 'سطوح تیره', hex: '#121A4A', cls: 'bg-navy' },
];
const SUPPORT_COLORS = [
  { name: 'متن', hex: '#121A4A', cls: 'bg-ink text-white' },
  { name: 'متن دوم', hex: '#4B5578', cls: 'bg-ink-2 text-white' },
  { name: 'خط', hex: '#E3E6EF', cls: 'bg-line text-ink' },
  { name: 'پس‌زمینه', hex: '#F4F5FA', cls: 'border border-line bg-surface text-ink' },
  { name: 'لاجوردی ۵۰', hex: '#ECEEFD', cls: 'bg-primary-50 text-primary' },
  { name: 'زعفرانی ۵۰', hex: '#FEF6E4', cls: 'bg-saffron-50 text-warning' },
];

function ColorCard() {
  return (
    <SectionCard title="رنگ" description="سه رنگ با سه نقش ثابت. آبی لاجوردی برای اقدام، زعفرانی فقط برای دستاورد، و سرمه‌ای برای متن و سطوح تیره.">
      <div className="grid grid-cols-3 gap-2.5">
        {MAIN_COLORS.map((c) => (
          <div key={c.hex} className={cn('flex h-[112px] flex-col justify-end rounded-[16px] p-3 text-white', c.cls)}>
            <div className="text-[15px] font-extrabold">{c.name}</div>
            <div className="mt-0.5 text-xs text-white/85">{c.role}</div>
            <div dir="ltr" className="mt-0.5 text-end text-xs text-white/85">
              {c.hex}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {SUPPORT_COLORS.map((c) => (
          <div key={c.name} title={c.hex} className={cn('flex h-12 items-end justify-start rounded-[10px] p-1.5 text-[10px] leading-tight font-bold whitespace-nowrap', c.cls)}>
            {c.name}
          </div>
        ))}
      </div>
      <div className="mt-5 text-[13px] text-ink-2">رنگ وضعیت؛ همیشه همراه آیکون و متن</div>
      <div className="mt-3 flex flex-wrap gap-2">
        <StatusBadge status="pending" />
        <StatusBadge status="approved" />
        <StatusBadge status="rejected" />
        <StatusBadge status="correction_required" />
        <StatusBadge status="certificate_issued" />
      </div>
    </SectionCard>
  );
}

const TYPE_ROWS = [
  { spec: 'Display 52/900', cls: 'text-[40px] leading-tight font-black sm:text-display', sample: `${faPercent(92)} حضور` },
  { spec: 'H1 34/800', cls: 'text-[28px] leading-tight font-extrabold sm:text-h1', sample: 'کلاس‌های امروز' },
  { spec: 'H2 22/700', cls: 'text-h2', sample: `پیشرفت اسپلیت ${faNum(180)}` },
  { spec: 'Body 16/400', cls: 'text-body', sample: `هنرجو در جلسهٔ امروز ${faNum(5)} درصد پیشرفت داشت.` },
  { spec: 'Caption 13/600', cls: 'text-caption', sample: 'آخرین به‌روزرسانی: ۲۵ آبان ۱۴۰۵' },
];

function TypeCard() {
  return (
    <SectionCard title="تایپوگرافی" description="وزیرمتن با اعداد فارسی، در پنج اندازه. عددها درشت و سنگین، توضیحات سبک و خوانا.">
      <ul className="divide-y divide-line">
        {TYPE_ROWS.map((r) => (
          <li key={r.spec} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
            <span className={cn('min-w-0 text-ink', r.cls)}>{r.sample}</span>
            <span dir="ltr" className="shrink-0 text-xs text-ink-2/80">
              {r.spec}
            </span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

function ProgressCard() {
  return (
    <SectionCard
      title="پیشرفت و دستاورد"
      description="نشان مهارت (درون باشگاه، صادرشده توسط مربی) با گواهی رسمی (بازبینی‌شده توسط سِکو) هیچ‌وقت یک شکل ندارند."
    >
      <div className="flex flex-wrap items-start justify-center gap-x-6 gap-y-5 sm:flex-nowrap sm:justify-between sm:gap-3">
        <SkillArc value={68} size={164} label="کمان پیشرفت" />
        <div className="flex flex-col items-center pt-1 text-center">
          <span className="grid size-[76px] place-items-center rounded-[20px] border-2 border-primary-50 bg-primary-50/70 text-primary">
            <Gauge className="size-9" strokeWidth={2.2} aria-hidden="true" />
          </span>
          <span className="mt-3 text-sm font-bold text-ink">نشان مهارت</span>
          <span className="text-xs text-ink-2">مربی</span>
        </div>
        <div className="flex flex-col items-center pt-1 text-center">
          <span className="grid size-[80px] place-items-center rounded-full bg-gradient-to-b from-[#F6C453] to-saffron text-[22px] font-black text-navy shadow-[0_0_0_5px_#FEF6E4,0_8px_18px_-6px_rgb(232_163_23/0.6)]">
            {faNum(180)}°
          </span>
          <span className="mt-3 text-sm font-bold text-ink">گواهی رسمی</span>
          <span className="text-xs text-ink-2">بازبینی سکو</span>
        </div>
      </div>
      <div className="mt-8 text-[13px] text-ink-2">نوار پیشرفت</div>
      <div className="mt-3 flex items-center gap-3">
        <Progress value={72} aria-label="نوار پیشرفت" className="h-2" indicatorClassName="bg-success" />
        <span className="shrink-0 text-xs font-bold text-ink">{faPercent(72)}</span>
      </div>
    </SectionCard>
  );
}

/* ---------- row 3: controls · flow · feedback ---------- */

function ControlsCard() {
  return (
    <SectionCard title="دکمه‌ها و فیلدها" description="در هر صفحه فقط یک دکمهٔ اصلی. برچسب‌ها همیشه بالای فیلد، نه داخل آن.">
      <SubLabel>دکمه‌ها</SubLabel>
      {/* Board 01 shows three compact (40px) buttons per row. */}
      <div className="flex flex-wrap items-center gap-2.5">
        <Button className="h-10 px-3.5 text-[13px]">ثبت‌نام در سِکو</Button>
        <Button variant="outline" className="h-10 px-3.5 text-[13px]">
          ذخیرهٔ پیش‌نویس
        </Button>
        <Button variant="ghost" className="h-10 px-2.5 text-[13px]">
          انصراف
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <Button disabled className="h-10 px-3.5 text-[13px]">
          غیرفعال
        </Button>
        <Button aria-busy="true" className="h-10 bg-[#2A35C4] px-3.5 text-[13px]">
          <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden="true" />
          در حال ارسال
        </Button>
        <Button variant="navy" size="sm" className="h-10 px-3.5 text-[13px]">
          <Plus data-icon="inline-start" aria-hidden="true" />
          کلاس جدید
        </Button>
      </div>

      <div className="mt-6">
        <SubLabel>فیلدها</SubLabel>
        <div className="space-y-4">
          <div>
            <Label htmlFor="ds-nid" className="mb-2 text-sm font-bold text-ink">
              کد ملی
            </Label>
            <div className="relative">
              <Input id="ds-nid" defaultValue="۲۲۸۰۱۹۴۷۶۳" inputMode="numeric" className="border-primary pe-11" />
              <Check className="pointer-events-none absolute end-4 top-1/2 size-4 -translate-y-1/2 text-success" aria-hidden="true" />
            </div>
          </div>
          <div>
            <Label htmlFor="ds-mobile" className="mb-2 text-sm font-bold text-ink">
              شمارهٔ موبایل
            </Label>
            <Input id="ds-mobile" defaultValue="۰۹۱۷۳۰" inputMode="tel" aria-invalid="true" aria-describedby="ds-mobile-err" />
            <p id="ds-mobile-err" className="mt-2 flex items-center gap-1.5 text-[13px] text-danger">
              <TriangleAlert className="size-3.5 shrink-0" aria-hidden="true" />
              شماره باید ۱۱ رقم باشد و با ۰۹ شروع شود.
            </p>
          </div>
        </div>
      </div>
    </SectionCard>
  );
}

function FlowCard() {
  return (
    <SectionCard title="فرایند و بارگذاری" description="نشانگر مرحله در همهٔ فرایندهای چندمرحله‌ای؛ بارگذاری با پیش‌نمایش و پیشرفت.">
      <SubLabel>نشانگر مرحله</SubLabel>
      <Stepper steps={['نقش', 'اطلاعات', 'مدارک', 'تأیید']} current={1} className="hidden sm:flex" />
      <Stepper steps={['نقش', 'اطلاعات', 'مدارک', 'تأیید']} current={1} variant="bar" className="sm:hidden" />
      <div className="mt-6">
        <SubLabel>بارگذاری مدرک</SubLabel>
        <FileDrop
          kind="document"
          accept="application/pdf,image/jpeg,image/png"
          title="بارگذاری گواهی مربیگری"
          hint="PDF یا JPG، حداکثر ۵ مگابایت"
          maxBytes={5 * 1024 * 1024}
          onUploaded={() => {}}
        />
        <FilePreviewRow className="mt-3" name="عکس-۳x۴.jpg" size={1.2 * 1024 * 1024} phase="done" pct={100} />
      </div>
    </SectionCard>
  );
}

function FeedbackCard() {
  return (
    <SectionCard title="بازخورد و حالت خالی" description="هر اقدام یک پاسخ روشن دارد. صفحهٔ خالی همیشه قدم بعدی را نشان می‌دهد.">
      <div role="status" className="flex items-center gap-3 rounded-[16px] bg-navy px-5 py-4 text-white">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-success">
          <Check className="size-4" strokeWidth={3} aria-hidden="true" />
        </span>
        <div>
          <div className="text-[15px] font-bold">حضور و غیاب ثبت شد</div>
          <div className="text-xs text-white/70">۱۸ نفر حاضر، ۲ نفر غایب</div>
        </div>
      </div>
      <EmptyState
        className="mt-4"
        icon={ClipboardList}
        title="هنوز برنامهٔ تمرینی ندارید"
        description="از قالب‌های استاندارد تکواندو، ووشو یا کونگ‌فو شروع کنید."
        action={
          <Button size="sm" className="h-10 px-4">
            <Plus data-icon="inline-start" aria-hidden="true" />
            ساخت برنامه از قالب
          </Button>
        }
      />
    </SectionCard>
  );
}

/* ---------- row 4: principles ---------- */

const PRINCIPLES = [
  {
    n: 'اصل یک',
    title: 'هر بار یک قدم',
    text: 'فرم‌ها چندمرحله‌ای‌اند و فقط فیلدهای همان نقش نمایش داده می‌شود. گزینه‌های پیشرفته پشت «بیشتر» می‌مانند.',
  },
  {
    n: 'اصل دو',
    title: 'عدد، قبل از نمودار',
    text: 'داشبورد اول جواب می‌دهد «امروز چه خبر است؟» و بعد روند را نشان می‌دهد. هیچ نمودار تزئینی نیست.',
  },
  {
    n: 'اصل سه',
    title: 'وضعیت همیشه پیداست',
    text: 'هر درخواست برچسب وضعیت دارد: رنگ، آیکون و متن با هم. کاربر هیچ‌وقت منتظرِ نامعلوم نمی‌ماند.',
  },
  {
    n: 'اصل چهار',
    title: 'زعفرانی کمیاب است',
    text: 'رنگ زعفرانی فقط وقتی ظاهر می‌شود که کسی واقعاً به دستاوردی رسیده باشد. همین کمیابی به آن ارزش می‌دهد.',
  },
];

/* ---------- page ---------- */

/** Living style guide — reproduces board 01 (UXUI Images/01-brand-system.png). */
export function DesignSystemPage() {
  return (
    <div className="min-h-dvh bg-page">
      <div className="mx-auto max-w-[1680px] px-4 py-10 sm:px-8 xl:px-[84px] sm:py-16 lg:py-[72px]">
        <header>
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full bg-navy text-base font-bold text-white">۱</span>
            <span className="text-[15px] font-semibold text-ink-2">هویت بصری و سیستم طراحی</span>
          </div>
          <h1 className="mt-6 text-[34px] leading-[1.3] font-black text-ink sm:text-[44px] lg:text-display">
            سِکو؛ جایی که پیشرفت دیده می‌شود
          </h1>
          <p className="mt-5 max-w-[690px] text-base leading-8 text-ink-2 sm:text-lg sm:leading-9">
            نشانهٔ اصلی برند یک کمان ۱۸۰ درجه است: هم شکل حرکت اسپلیت، هم عقربهٔ پیشرفت. همین کمان در لوگو، نمودار پیشرفت مهارت، نشان
            دیجیتال و گواهی رسمی تکرار می‌شود.
          </p>
        </header>

        <div className="mt-10 space-y-5 sm:mt-14">
          <IdentityRow />
          <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr_1fr]">
            <ColorCard />
            <TypeCard />
            <ProgressCard />
          </div>
          <div className="grid gap-5 lg:grid-cols-[1fr_1fr_1.1fr]">
            <ControlsCard />
            <FlowCard />
            <FeedbackCard />
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PRINCIPLES.map((p) => (
              <Card key={p.n} className="p-6 sm:p-7">
                <div className="text-[13px] font-bold text-primary">{p.n}</div>
                <h3 className="mt-3 text-lg font-extrabold text-ink">{p.title}</h3>
                <p className="mt-3 text-sm leading-7 text-ink-2">{p.text}</p>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
