import { Copy, KeyRound, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useIssueLinkCode } from '@/features/family/api';
import { PageTitle, Panel } from '@/features/family/ui';
import { faDate, faNum, faTime } from '@/lib/format';

const STEPS = [
  'کد ۶ رقمی را بسازید.',
  'کد را به پدر یا مادر بدهید.',
  'والد در حساب خود، بخش «افزودن فرزند»، کد را وارد می‌کند.',
];

/** /student/link-parent — issue a one-time 6-digit code a parent enters to see this student's data (valid 7 days). */
export default function StudentLinkParentPage() {
  const m = useIssueLinkCode();
  const code = m.data;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code!.code);
      toast.success('کد کپی شد.');
    } catch {
      toast.error('کپی ممکن نشد؛ کد را دستی بنویسید.');
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-4 lg:space-y-5">
      <PageTitle title="اتصال حساب والدین" subtitle="والدین حضور، پیشرفت، نشان‌ها و برنامهٔ شما را می‌بینند و اگر زیر ۱۸ سال باشید، خریدها و ثبت‌نام‌ها را تأیید می‌کنند." />

      <Panel title="کد اتصال" as="section">
        {code ? (
          <div className="text-center">
            <p
              dir="ltr"
              aria-label={`کد اتصال: ${faNum(code.code)}`}
              className="mx-auto select-all rounded-card bg-surface px-4 py-4 font-black tracking-[0.35em] text-ink tabular-nums text-[34px] sm:text-[40px]"
            >
              {faNum(code.code)}
            </p>
            <p className="mt-3 text-sm text-ink-2">
              معتبر تا {faDate(code.expiresAt)} · ساعت {faTime(code.expiresAt)}
            </p>
            <p className="text-caption font-normal text-ink-2">یک‌بار مصرف است؛ ساخت کد جدید، کد قبلی را باطل می‌کند.</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={copy}>
                <Copy aria-hidden="true" />
                کپی کد
              </Button>
              <Button variant="outline" onClick={() => m.mutate()} disabled={m.isPending}>
                <RefreshCw aria-hidden="true" />
                ساخت کد جدید
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-primary-50 text-primary">
              <KeyRound className="size-6" aria-hidden="true" />
            </span>
            <p className="mt-3 text-sm text-ink-2">هنوز کدی نساخته‌اید.</p>
            <Button className="mt-4 w-full" size="lg" onClick={() => m.mutate()} disabled={m.isPending}>
              {m.isPending ? 'در حال ساخت…' : 'ساخت کد ۶ رقمی'}
            </Button>
          </div>
        )}
        {m.error && (
          <p role="alert" className="mt-3 text-center text-sm text-danger">
            {m.error.message}
          </p>
        )}
      </Panel>

      <Panel title="چطور کار می‌کند؟">
        <ol className="space-y-2.5">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-start gap-3 text-sm text-ink">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary-50 text-caption text-primary">{faNum(i + 1)}</span>
              {s}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
