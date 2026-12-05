import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Panel } from '@/features/coach/ui';
import { blockAd, engagementKeys, fetchAdminAds } from '@/features/engagement/api';

/** Admin: moderation of coach ads. */
export default function AdminCoachAdsPage() {
  const qc = useQueryClient();
  const ads = useQuery({ queryKey: engagementKeys.adminAds, queryFn: fetchAdminAds });
  const block = useMutation({
    mutationFn: (v: { id: string; blocked: boolean }) => blockAd(v.id, v.blocked),
    onSuccess: () => qc.invalidateQueries({ queryKey: engagementKeys.adminAds }),
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <div className="space-y-5">
      <h1 className="text-[26px] font-extrabold text-ink">تبلیغات مربیان</h1>
      <Panel title="تبلیغ‌ها">
        {ads.data && !ads.data.items.length && <p className="text-sm text-ink-2">هنوز تبلیغی ثبت نشده است.</p>}
        <ul className="divide-y divide-line">
          {ads.data?.items.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 py-3 text-sm">
              <span className="min-w-0 break-words">{a.coachName}: {a.title} {a.body} <bdi dir="ltr">{a.linkUrl}</bdi></span>
              <Button variant="outline" onClick={() => block.mutate({ id: a.id, blocked: !a.blocked })}>{a.blocked ? 'رفع پنهان‌سازی' : 'پنهان کردن'}</Button>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
