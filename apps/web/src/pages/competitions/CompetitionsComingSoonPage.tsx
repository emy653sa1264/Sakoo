import { Trophy } from 'lucide-react';

/** Phase 7 placeholder (design board 06): the competition engine is design-only, nothing is built behind this page. */
export default function CompetitionsComingSoonPage() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6">
      <h2 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">مسابقات</h2>
      <div className="mx-auto mt-10 flex max-w-md flex-col items-center gap-3.5 rounded-card border border-line bg-white px-5 py-12 text-center shadow-sm">
        <div
          aria-hidden="true"
          className="grid size-24 place-items-center rounded-full bg-gradient-to-b from-primary-50 via-[#A9ACF5] to-[#7D82D6] text-white"
        >
          <Trophy className="size-10" />
        </div>
        <h1 className="text-3xl font-extrabold text-ink">به‌زودی</h1>
        <p className="text-ink-2">ثبت‌نام، جدول مسابقات و کارت دیجیتال ورزشکاران به‌زودی در سِکو فعال می‌شود.</p>
        <span className="rounded-full bg-saffron-50 px-3 py-1 text-xs font-bold text-[#9A6A00]">در حال آماده‌سازی</span>
      </div>
    </div>
  );
}
