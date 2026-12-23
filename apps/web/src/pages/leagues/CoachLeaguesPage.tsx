import { PendingMissions } from '@/features/leagues/PendingMissions';

export default function CoachLeaguesPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-[26px] font-extrabold text-ink">مأموریت‌های لیگ</h1>
      <PendingMissions as="coach" />
    </div>
  );
}
