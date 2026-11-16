import { ParentChildPage } from '@/features/family/children';
import { TuitionList } from '@/features/tuition/TuitionList';

/** /parent/payments — the selected child's monthly class fees, paid by the parent. */
export default function ParentPaymentsPage() {
  return <ParentChildPage title="شهریه و پرداخت‌ها">{(child) => <TuitionList key={child.id} studentId={child.id} />}</ParentChildPage>;
}
