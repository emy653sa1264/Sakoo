import type { CoachAdDto } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from '@/features/coach/ui';
import { engagementKeys, fetchCoachAds, fetchMyAd, saveMyAd } from './api';

function AdForm({ ad }: { ad: CoachAdDto | null }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ title: ad?.title ?? '', body: ad?.body ?? '', linkUrl: ad?.linkUrl ?? '', active: ad?.active ?? true });
  const save = useMutation({
    mutationFn: () => saveMyAd(form),
    onSuccess: () => { toast.success('تبلیغ ذخیره شد.'); return qc.invalidateQueries({ queryKey: engagementKeys.myAd }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      <Input aria-label="عنوان تبلیغ" placeholder="عنوان تبلیغ" maxLength={80} required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      <Input aria-label="نشانی پیوند" placeholder="https://" dir="ltr" maxLength={300} value={form.linkUrl} onChange={(e) => setForm({ ...form, linkUrl: e.target.value })} />
      <Input aria-label="متن تبلیغ" placeholder="متن تبلیغ" maxLength={300} className="sm:col-span-2" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
      <label className="flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
        نمایش به شاگردان
      </label>
      <Button type="submit" disabled={save.isPending} className="sm:justify-self-end">ذخیرهٔ تبلیغ</Button>
    </form>
  );
}

/** The coach's own advertisement box. */
export function CoachAdBox() {
  const q = useQuery({ queryKey: engagementKeys.myAd, queryFn: fetchMyAd });
  if (!q.data) return null;
  return (
    <Panel title="باکس تبلیغاتی من" subtitle={q.data.ad?.blocked ? 'این تبلیغ توسط مدیر سکو پنهان شده است.' : 'برای شاگردان و والدین آن‌ها نمایش داده می‌شود.'} className="mt-5">
      <AdForm ad={q.data.ad} />
    </Panel>
  );
}

/** Ads of the viewer's coaches (student and parent homes). */
export function CoachAdsStrip() {
  const q = useQuery({ queryKey: engagementKeys.coachAds, queryFn: fetchCoachAds });
  if (!q.data?.items?.length) return null;
  return (
    <section aria-label="تبلیغات مربیان" className="grid gap-3 sm:grid-cols-2">
      {q.data.items.map((a) => (
        <article key={a.id} className="sm:only:col-span-2 rounded-card border border-line/70 bg-white p-4 shadow-card">
          <p className="text-caption font-normal text-ink-2">تبلیغ · {a.coachName}</p>
          <h3 className="mt-1 font-extrabold text-ink">{a.title}</h3>
          {a.body && <p className="mt-1 text-sm text-ink-2">{a.body}</p>}
          {a.linkUrl && <a href={a.linkUrl} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 inline-block text-sm text-primary hover:underline">مشاهده</a>}
        </article>
      ))}
    </section>
  );
}
