import { ANALYTICS_BOOKING_STATUS_LABEL } from '@seko/shared';
import { Download } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { downloadExport, type AnalyticsFilters } from '@/features/analytics/api';
import { useCities, useDisciplines, useProvinces } from '@/lib/queries';
import { cn } from '@/lib/utils';

const field = 'h-11 rounded-control border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary';

export function Kpi({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-card bg-white p-4 shadow-card">
      <p className="text-[13px] text-ink-2">{label}</p>
      <p className={cn('mt-1 text-[22px] font-extrabold text-ink', tone)}>{value}</p>
    </div>
  );
}

export function Panel({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn('min-w-0 rounded-card bg-white p-5 shadow-card', className)}>
      <h2 className="mb-4 text-[17px] font-extrabold text-ink">{title}</h2>
      {children}
    </section>
  );
}

export function EmptyNote({ children = 'برای این فیلترها داده‌ای ثبت نشده است.' }: { children?: ReactNode }) {
  return <p className="py-6 text-center text-sm text-ink-2">{children}</p>;
}

/** Filter bar of design 05 (range, sport, city, status, space / owner id) plus the export buttons. */
export function FilterBar({ value, onChange, kind }: { value: AnalyticsFilters; onChange: (v: AnalyticsFilters) => void; kind: 'financial' | 'marketing' }) {
  const [province, setProvince] = useState('');
  const [busy, setBusy] = useState<'xlsx' | 'pdf' | null>(null);
  const disciplines = useDisciplines();
  const provinces = useProvinces();
  const cities = useCities(province || undefined);
  const set = (patch: AnalyticsFilters) => onChange({ ...value, ...patch });

  const run = async (ext: 'xlsx' | 'pdf') => {
    setBusy(ext);
    try {
      await downloadExport(kind, ext, value);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-card bg-white p-4 shadow-card" role="search" aria-label="فیلترها">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-[13px] text-ink-2">
          از تاریخ
          <input aria-label="از تاریخ" type="date" dir="ltr" value={value.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} className={cn(field, 'mt-1 block')} />
        </label>
        <label className="text-[13px] text-ink-2">
          تا تاریخ
          <input aria-label="تا تاریخ" type="date" dir="ltr" value={value.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} className={cn(field, 'mt-1 block')} />
        </label>
        <select aria-label="رشته" className={field} value={value.sportId ?? ''} onChange={(e) => set({ sportId: e.target.value || undefined })}>
          <option value="">رشته: همه</option>
          {disciplines.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select aria-label="استان" className={field} value={province} onChange={(e) => { setProvince(e.target.value); set({ cityId: undefined }); }}>
          <option value="">استان: همه</option>
          {provinces.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select aria-label="شهر" className={field} value={value.cityId ?? ''} disabled={!province} onChange={(e) => set({ cityId: e.target.value || undefined })}>
          <option value="">شهر: همه</option>
          {cities.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select aria-label="وضعیت رزرو" className={field} value={value.status ?? ''} onChange={(e) => set({ status: e.target.value || undefined })}>
          <option value="">وضعیت: همه</option>
          {Object.entries(ANALYTICS_BOOKING_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <Input aria-label="شناسه فضا" dir="ltr" className="w-40" placeholder="شناسه فضا" value={value.spaceId ?? ''} onChange={(e) => set({ spaceId: e.target.value.trim() || undefined })} />
        <Input aria-label="شناسه مالک" dir="ltr" className="w-40" placeholder="شناسه مالک" value={value.ownerId ?? ''} onChange={(e) => set({ ownerId: e.target.value.trim() || undefined })} />
        <div className="ms-auto flex gap-2">
          <Button variant="outline" disabled={busy !== null} onClick={() => run('xlsx')}><Download aria-hidden="true" />خروجی Excel</Button>
          <Button variant="outline" disabled={busy !== null} onClick={() => run('pdf')}><Download aria-hidden="true" />خروجی PDF</Button>
        </div>
      </div>
    </div>
  );
}

/** Horizontal bars, one per row (label, value, share of the maximum). */
export function HBars({ rows, format }: { rows: { key: string; label: string; value: number }[]; format: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} aria-label={`${r.label}: ${format(r.value)}`}>
          <div className="flex justify-between text-[13px]"><span className="font-bold text-ink">{r.label}</span><span className="text-ink-2">{format(r.value)}</span></div>
          <div className="mt-1 h-2 rounded-pill bg-[#E8EAFD]"><div className="h-2 rounded-pill bg-primary" style={{ width: `${(r.value / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
