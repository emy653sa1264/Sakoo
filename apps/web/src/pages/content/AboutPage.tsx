import { Award, BadgeCheck, Building2, ClipboardList, Heart, ShieldCheck, User, Wallet, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

const AUDIENCE: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: ClipboardList, title: 'مربیان', text: 'کلاس، شاگرد، برنامهٔ تمرینی، حضور و غیاب، شهریه و پیشرفت مهارت در یک داشبورد.' },
  { icon: User, title: 'هنرجویان', text: 'برنامهٔ تمرین، کلاس‌ها و پیشرفت هر مهارت روی کمان ۱۸۰ درجه، همراه با نشان‌ها.' },
  { icon: Heart, title: 'والدین', text: 'حضور، پیشرفت و پرداخت‌های فرزند، ساده و شفاف، و گفت‌وگو با مربی.' },
  { icon: Building2, title: 'باشگاه‌ها و اشخاص حقوقی', text: 'مربیان، کلاس‌ها، ثبت‌نام‌ها و درآمد را یکجا مدیریت کنید.' },
];

const VALUES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: BadgeCheck, title: 'پیشرفت دیده می‌شود', text: 'هر جلسه ثبت می‌شود و هر قدم کوچک روی کمان پیشرفت معلوم است؛ انگیزه از دیدن مسیر می‌آید.' },
  { icon: Award, title: 'دستاورد معتبر', text: 'گواهی کلوب‌های حرفه‌ای با داوری ویدیو صادر می‌شود و هر کسی می‌تواند آن را با کد یا QR استعلام کند.' },
  { icon: ShieldCheck, title: 'اعتماد', text: 'هویت مربیان و باشگاه‌ها با مدارک بررسی می‌شود و اطلاعات هنرجویان، به‌ویژه کودکان، امانت است.' },
  { icon: Wallet, title: 'مالی شفاف', text: 'شهریه، کیف پول و برداشت‌ها با سابقهٔ کامل ثبت می‌شود؛ هیچ مبلغی گم نمی‌شود.' },
];

/** /about — «درباره ما». */
export default function AboutPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 sm:py-14">
      <section className="rounded-[28px] bg-navy px-6 py-10 text-white sm:px-10 sm:py-14">
        <p className="text-sm font-bold tracking-[0.3em] text-white/60">SEKO</p>
        <h1 className="mt-3 text-[30px] leading-tight font-extrabold sm:text-[44px]">سِکو؛ جایی که پیشرفت دیده می‌شود</h1>
        <p className="mt-4 max-w-2xl text-[15px] leading-8 text-white/80 sm:text-base">
          سِکو پلتفرم مدیریت ورزشی و ثبت دستاورد حرفه‌ای است؛ برای مربیانی که می‌خواهند وقتشان صرف آموزش شود نه کاغذبازی، برای هنرجویانی
          که می‌خواهند ببینند چقدر جلو رفته‌اند و برای والدینی که می‌خواهند در جریان باشند.
        </p>
        <p className="mt-3 max-w-2xl text-[15px] leading-8 text-white/80 sm:text-base">
          نشانهٔ ما یک کمان ۱۸۰ درجه است: هم شکل حرکت اسپلیت، هم عقربهٔ پیشرفت. همین کمان در نمودار مهارت، نشان دیجیتال و گواهی رسمی
          تکرار می‌شود.
        </p>
      </section>

      <section aria-labelledby="who" className="mt-12">
        <h2 id="who" className="text-[22px] font-extrabold text-ink sm:text-[26px]">سِکو برای چه کسانی است</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {AUDIENCE.map((a) => (
            <div key={a.title} className="rounded-card border border-line/70 bg-white p-5 shadow-card">
              <span className="grid size-11 place-items-center rounded-control bg-primary-50 text-primary">
                <a.icon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 font-extrabold text-ink">{a.title}</h3>
              <p className="mt-2 text-sm leading-7 text-ink-2">{a.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="values" className="mt-12">
        <h2 id="values" className="text-[22px] font-extrabold text-ink sm:text-[26px]">آنچه برایمان مهم است</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {VALUES.map((v) => (
            <div key={v.title} className="flex gap-4 rounded-card border border-line/70 bg-white p-5">
              <span className="grid size-11 shrink-0 place-items-center rounded-control bg-saffron-50 text-saffron">
                <v.icon className="size-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-extrabold text-ink">{v.title}</h3>
                <p className="mt-1.5 text-sm leading-7 text-ink-2">{v.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-12 flex flex-col items-start gap-4 rounded-card border border-line/70 bg-white p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div>
          <h2 className="text-lg font-extrabold text-ink sm:text-xl">به سِکو بپیوندید</h2>
          <p className="mt-1 text-sm leading-7 text-ink-2">نقشتان را انتخاب کنید؛ فقط فرم همان نقش باز می‌شود.</p>
        </div>
        <div className="flex gap-3">
          <Button asChild>
            <Link to="/register">ثبت‌نام در سِکو</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/faq">سؤالات متداول</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
