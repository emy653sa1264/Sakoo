import { ConsentStatusLabels, type ConsentStatus } from '@seko/shared';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Panel } from '@/features/family/ui';
import { faMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useMyConsent } from './api';
import { BirthDateForm } from './BirthDateForm';

const TONE: Record<ConsentStatus, string> = {
  pending: 'bg-warning-50 text-warning',
  approved: 'bg-success-50 text-success',
  rejected: 'bg-danger-50 text-danger',
  used: 'bg-surface text-ink-2',
};
export const ConsentPill = ({ status }: { status: ConsentStatus }) => (
  <span className={cn('shrink-0 rounded-pill px-2.5 py-1 text-xs font-bold', TONE[status])}>{ConsentStatusLabels[status]}</span>
);

/** Student home: what is missing before they can pay, and the requests still open with their parent. Hidden for adults. */
export function MyConsentCard() {
  const d = useMyConsent().data;
  if (!d) return null;
  if (d.needsBirthDate) {
    return (
      <Panel title="تاریخ تولد شما" subtitle="پیش از اولین خرید، رزرو یا ثبت‌نام لازم است.">
        <BirthDateForm />
      </Panel>
    );
  }
  if (!d.minor) return null;
  if (!d.hasParent) {
    return (
      <Panel title="حساب پدر یا مادر را وصل کنید" subtitle="چون زیر ۱۸ سال هستید، خرید، رزرو و مسابقه با تأیید آن‌ها انجام می‌شود.">
        <Button asChild><Link to="/student/link-parent">ساخت کد اتصال والدین</Link></Button>
      </Panel>
    );
  }
  const open = d.requests.filter((r) => r.status !== 'used').slice(0, 5);
  if (!open.length) return null;
  return (
    <Panel title="درخواست‌های من از پدر و مادر">
      <ul className="divide-y divide-line">
        {open.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold break-words text-ink">{r.title}</span>
              {r.amount > 0 && <span className="block text-caption font-normal text-ink-2">{faMoney(r.amount)}</span>}
            </span>
            <ConsentPill status={r.status} />
            {r.status === 'approved' && <Button asChild size="sm"><Link to={r.link}>ادامه</Link></Button>}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
