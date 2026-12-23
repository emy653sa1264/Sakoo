import { ParentApprovals } from '@/features/consent/ParentApprovals';

/** /parent/consents — what the children want to pay for, book or enter. */
export default function ParentConsentsPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-[26px] font-extrabold text-ink">اجازه‌های فرزندان</h1>
      <ParentApprovals />
    </div>
  );
}
