import { ChallengeInput } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from '@/features/coach/ui';
import { blockAd, createChallenge, engagementKeys, fetchAdminAds, fetchAdminChallenges, setChallengeActive } from '@/features/engagement/api';
import { faDate, faMoney, parseFaNumber } from '@/lib/format';

const empty = { title: '', description: '', fee: '0', startDate: '', endDate: '', target: '' };

/** Admin: challenges and moderation of coach ads. */
export default function AdminEngagementPage() {
  const qc = useQueryClient();
  const [f, setF] = useState(empty);
  const challenges = useQuery({ queryKey: engagementKeys.adminChallenges, queryFn: fetchAdminChallenges });
  const ads = useQuery({ queryKey: engagementKeys.adminAds, queryFn: fetchAdminAds });
  const onError = (e: unknown) => toast.error((e as Error).message);
  const create = useMutation({
    mutationFn: (body: ChallengeInput) => createChallenge(body),
    onSuccess: () => { toast.success('چالش ساخته شد.'); setF(empty); return qc.invalidateQueries({ queryKey: engagementKeys.challenges }); },
    onError,
  });
  const toggle = useMutation({ mutationFn: (v: { id: string; active: boolean }) => setChallengeActive(v.id, v.active), onSuccess: () => qc.invalidateQueries({ queryKey: engagementKeys.challenges }), onError });
  const block = useMutation({ mutationFn: (v: { id: string; blocked: boolean }) => blockAd(v.id, v.blocked), onSuccess: () => qc.invalidateQueries({ queryKey: engagementKeys.adminAds }), onError });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = ChallengeInput.safeParse({ ...f, fee: parseFaNumber(f.fee), target: parseFaNumber(f.target) });
    if (parsed.success) create.mutate(parsed.data);
    else toast.error(parsed.error.issues[0]?.message ?? 'ورودی نامعتبر است.');
  };
  const field = (key: keyof typeof empty, label: string, type = 'text') => (
    <label className="block text-sm font-bold text-ink">
      {label}
      <Input type={type} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
    </label>
  );
  return (
    <div className="space-y-5">
      <h1 className="text-[26px] font-extrabold text-ink">چالش‌ها و تبلیغات</h1>
      <Panel title="چالش جدید">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          {field('title', 'عنوان')}
          {field('description', 'توضیح')}
          {field('fee', 'هزینه (تومان)')}
          {field('target', 'هدف (روز)')}
          {field('startDate', 'شروع', 'date')}
          {field('endDate', 'پایان', 'date')}
          <Button type="submit" disabled={create.isPending}>ساخت چالش</Button>
        </form>
      </Panel>
      <Panel title="چالش‌ها">
        <ul className="divide-y divide-line">
          {challenges.data?.items.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-3 text-sm">
              <span>{c.title} · {faMoney(c.fee)} · {faDate(c.startDate)} تا {faDate(c.endDate)}</span>
              <Button variant="outline" onClick={() => toggle.mutate({ id: c.id, active: !c.active })}>{c.active ? 'توقف' : 'فعال‌سازی'}</Button>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="تبلیغات مربیان">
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
