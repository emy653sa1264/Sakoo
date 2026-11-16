import { PageTitle } from '@/features/family/ui';
import { TuitionList } from '@/features/tuition/TuitionList';

/** /student/payments — the student's monthly class fees. */
export default function StudentPaymentsPage() {
  return (
    <div className="space-y-4 lg:space-y-5">
      <PageTitle title="شهریه و پرداخت‌ها" subtitle="شهریهٔ ماه جاری و ماه قبل کلاس‌های شما" />
      <TuitionList />
    </div>
  );
}
