import { useQuery } from '@tanstack/react-query';
import { Flame } from 'lucide-react';
import { Link } from 'react-router';
import { StoredImage } from '@/features/commerce/ui';
import { fetchOffers, offerKeys, type OfferCard } from '@/features/offers/api';
import { fileIdOf } from '@/features/spaces/api';
import { faDate, faInt, faNum, faRelative } from '@/lib/format';

/** «⏱ ۲ ساعت دیگر» — remaining time until the offer ends. */
export const remaining = (expiresAt: string) => `⏱ ${faRelative(expiresAt)}`;

/** Discount badge «۳۰٪ تخفیف». */
export const percentBadge = (p: number) => `${faNum(p)}٪ تخفیف`;

function OfferCardView({ o, sportName }: { o: OfferCard; sportName: string }) {
  return (
    <article className="h-full">
      <Link
        to={`/spaces/${encodeURIComponent(o.spaceId)}`}
        className="flex h-full flex-col rounded-[20px] border border-line bg-white p-3 shadow-[0_8px_24px_-16px_rgb(20_24_60/0.25)] transition-shadow hover:shadow-[0_12px_28px_-14px_rgb(20_24_60/0.35)]"
      >
        <StoredImage fileId={fileIdOf(o.imageUrl)} seed={o.sportId + o.spaceId} alt="" className="aspect-[1.9] rounded-[14px]">
          <span className="absolute end-2 top-2 rounded-pill bg-danger-50 px-3 py-1 text-[12px] font-extrabold text-danger">{percentBadge(o.discountPercent)}</span>
          <span className="absolute start-2 top-2 rounded-pill bg-white/90 px-3 py-1 text-[12px] font-bold text-ink-2">{remaining(o.expiresAt)}</span>
        </StoredImage>
        <h3 className="mt-3 text-[15px] font-extrabold text-ink">
          {o.spaceName}
          {o.clubName && <span className="font-bold text-ink-2"> · {o.clubName}</span>}
        </h3>
        <p className="mt-1 text-[13px] text-ink-2">{sportName}</p>
        <p className="text-[13px] text-ink-2">
          {faDate(o.date)} · {faNum(o.start)} – {faNum(o.end)}
        </p>
        <p className="mt-auto flex items-end justify-between gap-2 pt-3">
          <span className="rounded-control bg-primary px-4 py-2 text-[13px] font-bold text-white">رزرو</span>
          <span className="text-end">
            <s className="block text-[12px] text-ink-2">{faInt(o.originalPrice)}</s>
            <span className="text-[17px] font-extrabold text-primary">{faInt(o.finalPrice)}</span>
            <span className="ms-1 text-[12px] text-ink-2">تومان</span>
          </span>
        </p>
      </Link>
    </article>
  );
}

/** «پیشنهادهای ویژه» strip above the marketplace list (design 01). Hidden when there is nothing to show. */
export default function OffersStrip({ sportId, cityId, sportName }: { sportId?: string; cityId?: string; sportName: (id: string) => string }) {
  const query = { sportId, cityId, page: 1, pageSize: 4 };
  const q = useQuery({ queryKey: offerKeys.public(query), queryFn: () => fetchOffers(query) });
  if (!q.data || q.data.items.length === 0) return null;
  return (
    <section className="mt-8" aria-labelledby="offers-strip-title">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="offers-strip-title" className="flex items-center gap-1.5 text-lg font-extrabold text-ink">
          <Flame className="size-5 text-warning" aria-hidden="true" />
          پیشنهادهای ویژه
        </h2>
        <span className="rounded-pill bg-warning-50 px-3 py-1 text-[12px] font-bold text-warning">ساعت‌های خالی با تخفیف</span>
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {q.data.items.map((o) => (
          <li key={o.id}>
            <OfferCardView o={o} sportName={sportName(o.sportId)} />
          </li>
        ))}
      </ul>
    </section>
  );
}
