import type { ChallengeDto } from '@seko/shared';
import { ProgressLine } from '@/features/onboarding/GettingStarted';
import { EmptyState } from '@/components/common/EmptyState';
import { Flame } from 'lucide-react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { LoadError, Loading, Panel } from '@/features/coach/ui';
import { checkInChallenge, engagementKeys, fetchChallenges, joinChallenge } from '@/features/engagement/api';
import { tehranToday } from '@/features/coach/labels';
import { faDate, faMoney, faNum } from '@/lib/format';

export default function ChallengesPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: engagementKeys.challenges, queryFn: fetchChallenges });
  const act = useMutation({
    mutationFn: (v: { id: string; join: boolean }) => (v.join ? joinChallenge(v.id) : checkInChallenge(v.id)),
    onSuccess: (_, v) => { toast.success(v.join ? 'ثبت‌نام شدید.' : 'امروز ثبت شد.'); return qc.invalidateQueries({ queryKey: engagementKeys.challenges }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const today = tehranToday();
  /** Why the button cannot be used now, if so. */
  const wait = (c: ChallengeDto) => {
    if (c.entry) return today < c.startDate ? 'هنوز شروع نشده' : today > c.endDate ? 'پایان یافت' : c.entry.days.includes(today) ? 'امروز ثبت شد' : null;
    const first = Date.parse(today > c.startDate ? today : c.startDate);
    return first + (c.target - 1) * 86_400_000 > Date.parse(c.endDate) ? 'فرصت ثبت‌نام گذشته' : null;
  };
  if (q.isLoading) return <Loading />;
  if (!q.data) return <LoadError error={q.error} />;
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <h1 className="text-[26px] font-extrabold text-ink">چالش‌ها</h1>
      {!q.data.items.length && <EmptyState className="bg-white" icon={Flame} title="فعلاً چالشی فعال نیست" description="دوره‌های آموزشی را ببینید." action={<Button asChild><Link to="/courses">دوره‌ها</Link></Button>} />}
      {q.data.items.map((c) => (
        <Panel key={c.id} title={c.title} subtitle={`${faDate(c.startDate)} تا ${faDate(c.endDate)} · هدف ${faNum(c.target)} روز`}>
          {c.description && <p className="mb-3 text-sm text-ink-2">{c.description}</p>}
          {c.entry && <div className="mb-3"><ProgressLine done={c.entry.days.length} total={c.target} label="روزهای تمرین" /></div>}
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-bold text-ink">
              {c.entry ? (c.entry.completed ? 'تکمیل شد' : 'در حال انجام') : c.fee ? faMoney(c.fee) : 'رایگان'}
            </p>
            {!c.entry?.completed && (
              <Button disabled={act.isPending || !!wait(c)} onClick={() => act.mutate({ id: c.id, join: !c.entry })}>
                {wait(c) ?? (c.entry ? 'ثبت تمرین امروز' : c.fee ? 'پرداخت از کیف پول و ثبت‌نام' : 'ثبت‌نام')}
              </Button>
            )}
          </div>
        </Panel>
      ))}
    </div>
  );
}
