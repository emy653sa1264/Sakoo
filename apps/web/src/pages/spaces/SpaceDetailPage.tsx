import { useQuery } from '@tanstack/react-query';
import { ArrowRight, MapPin, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { StoredImage } from '@/features/commerce/ui';
import { DAY_NAMES, fetchSpace, fileIdOf, PRICING_LABEL, spaceKeys } from '@/features/spaces/api';
import { fetchSpaceOffers, offerKeys } from '@/features/offers/api';
import { faDate, faInt, faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import { percentBadge, remaining } from './OffersStrip';
import { useSportName, WRAP } from './parts';

const faTime = (t: string) => faNum(t);

/** /spaces/:id — design 02 detail phone layout, responsive: gallery, info, equipment, weekly schedule, price + booking. */
export default function SpaceDetailPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: spaceKeys.detail(id), queryFn: () => fetchSpace(id) });
  const offers = useQuery({ queryKey: offerKeys.space(id), queryFn: () => fetchSpaceOffers(id), enabled: !!id });
  const sportName = useSportName();
  const [active, setActive] = useState(0);

  if (q.isLoading) return <div className={cn(WRAP, 'py-8')}><Skeleton className="h-72 rounded-card" /></div>;
  if (q.isError || !q.data) {
    return (
      <div className={cn(WRAP, 'py-10')}>
        <EmptyState icon={MapPin} title="فضا پیدا نشد" description="این فضا منتشر نشده یا حذف شده است." action={<Button asChild variant="outline"><Link to="/spaces">بازگشت به فضاها</Link></Button>} />
      </div>
    );
  }
  const s = q.data;
  const byDay = DAY_NAMES.map((name, day) => ({ name, windows: s.schedule.filter((w) => w.day === day).sort((a, b) => a.start.localeCompare(b.start)) })).filter((d) => d.windows.length);
  const imageId = fileIdOf(s.imageUrls[active]);
  return (
    <div className={cn(WRAP, 'py-6 sm:py-10')}>
      <Link to="/spaces" className="inline-flex items-center gap-1 text-sm font-bold text-primary">
        <ArrowRight className="size-4" aria-hidden="true" />
        فضاهای تمرینی
      </Link>
      <div className="mt-4 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <StoredImage fileId={imageId} seed={s.sportId + s.id} alt={s.name} className="aspect-[1.7] rounded-[24px]" />
          {s.imageUrls.length > 1 && (
            <ul className="mt-3 flex gap-2 overflow-x-auto" aria-label="تصاویر">
              {s.imageUrls.map((u, i) => (
                <li key={u}>
                  <button type="button" aria-label={`تصویر ${faNum(i + 1)}`} aria-pressed={i === active} onClick={() => setActive(i)} className={cn('block rounded-control border-2', i === active ? 'border-primary' : 'border-transparent')}>
                    <StoredImage fileId={fileIdOf(u)} seed={s.id + i} alt="" className="size-16 rounded-[10px]" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h1 className="text-[26px] leading-tight font-extrabold text-ink">{s.name}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-2">
            <span>{s.clubName ?? s.ownerName}</span>
            <span aria-hidden="true">·</span>
            <span>{sportName(s.sportId)}</span>
            <span aria-hidden="true">·</span>
            <Users className="size-3.5" aria-hidden="true" />
            <span>ظرفیت {faNum(s.capacity)} نفر</span>
          </p>
          <p className="mt-2 flex items-start gap-1.5 text-sm text-ink-2">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {s.address}
          </p>
          {s.description && <p className="mt-4 text-[15px] leading-7 text-ink">{s.description}</p>}

          {s.equipment.length > 0 && (
            <section className="mt-5" aria-label="امکانات">
              <h2 className="text-sm font-extrabold text-ink">امکانات</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {s.equipment.map((e) => (
                  <li key={e} className="rounded-pill border border-line bg-white px-3.5 py-1.5 text-[13px] font-bold text-ink">{e}</li>
                ))}
              </ul>
            </section>
          )}

          <section className="mt-5" aria-label="برنامه هفتگی">
            <h2 className="text-sm font-extrabold text-ink">برنامهٔ هفتگی</h2>
            <ul className="mt-2 divide-y divide-line rounded-card border border-line bg-white">
              {byDay.map((d) => (
                <li key={d.name} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <span className="font-bold text-ink">{d.name}</span>
                  <span className="text-ink-2">{d.windows.map((w) => `${faTime(w.start)} – ${faTime(w.end)}`).join('، ')}</span>
                </li>
              ))}
            </ul>
          </section>

          {offers.data && offers.data.length > 0 && (
            <section className="mt-5" aria-label="پیشنهادهای ویژهٔ این فضا">
              <h2 className="text-sm font-extrabold text-ink">پیشنهادهای ویژه</h2>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {offers.data.map((o) => (
                  <li key={o.id} className="rounded-control border border-warning/40 bg-warning-50 px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-bold text-ink">{faDate(o.date)} · {faTime(o.start)} – {faTime(o.end)}</span>
                      <span className="rounded-pill bg-danger-50 px-2.5 py-0.5 text-[12px] font-extrabold text-danger">{percentBadge(o.discountPercent)}</span>
                    </div>
                    <p className="mt-1 flex items-baseline gap-2">
                      <s className="text-[12px] text-ink-2">{faInt(o.originalPrice)}</s>
                      <span className="text-[16px] font-extrabold text-primary">{faMoney(o.finalPrice)}</span>
                    </p>
                    <p className="mt-0.5 text-[12px] text-ink-2">{remaining(o.expiresAt)}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="mt-6 rounded-card bg-primary-50 p-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-ink-2">قیمت پایه / {PRICING_LABEL[s.pricingType]}</span>
              <span className="text-[22px] font-extrabold text-primary">{faMoney(s.basePrice)}</span>
            </div>
            <Button type="button" size="lg" className="mt-3 w-full" disabled>رزرو</Button>
            <p className="mt-2 text-center text-[13px] text-ink-2">به‌زودی</p>
          </div>
        </div>
      </div>
    </div>
  );
}
