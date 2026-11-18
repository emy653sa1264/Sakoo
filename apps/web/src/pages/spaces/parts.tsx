import type { SpaceCard, SpaceStatus } from '@seko/shared';
import { Check, CircleOff, Clock3, Users, X } from 'lucide-react';
import { Link } from 'react-router';
import { Pill, StoredImage } from '@/features/commerce/ui';
import { fileIdOf, PRICING_LABEL, STATUS_LABEL, STATUS_TONE } from '@/features/spaces/api';
import { faMoney, faNum } from '@/lib/format';
import { useDisciplines } from '@/lib/queries';

export const WRAP = 'mx-auto w-full max-w-[1200px] px-4 sm:px-6';

/** Resolves a discipline id to its Persian name (falls back to nothing while loading). */
export function useSportName() {
  const d = useDisciplines();
  const map = new Map((d.data ?? []).map((x) => [x.id, x.name]));
  return (id: string) => map.get(id) ?? '';
}

/** Marketplace card — design 01 «همه فضاهای تمرینی» (image tile, name · club, sport meta, price). */
export function SpaceCardView({ s, sportName }: { s: SpaceCard; sportName: string }) {
  return (
    <article className="h-full">
      <Link to={`/spaces/${encodeURIComponent(s.id)}`} className="flex h-full flex-col rounded-[20px] border border-line bg-white p-3 shadow-[0_8px_24px_-16px_rgb(20_24_60/0.25)] transition-shadow hover:shadow-[0_12px_28px_-14px_rgb(20_24_60/0.35)]">
        <StoredImage fileId={fileIdOf(s.imageUrl)} seed={s.sportId + s.id} alt={s.name} className="aspect-[1.9] rounded-[14px]" />
        <h3 className="mt-3 text-[15px] font-extrabold text-ink">
          {s.name}
          {s.clubName && <span className="font-bold text-ink-2"> · {s.clubName}</span>}
        </h3>
        <p className="mt-1 flex items-center gap-1.5 text-[13px] text-ink-2">
          {sportName && <span>{sportName}</span>}
          {sportName && <span aria-hidden="true">·</span>}
          <Users className="size-3.5" aria-hidden="true" />
          <span>ظرفیت {faNum(s.capacity)} نفر</span>
        </p>
        <p className="mt-auto flex items-baseline justify-between gap-2 pt-3">
          <span className="text-[12px] text-ink-2">قیمت پایه / {PRICING_LABEL[s.pricingType]}</span>
          <span className="text-[17px] font-extrabold text-ink">{faMoney(s.basePrice)}</span>
        </p>
      </Link>
    </article>
  );
}

/** Status pill with icon + text (status is never colour alone). */
export function SpaceStatusPill({ status }: { status: SpaceStatus }) {
  const Icon = { pending: Clock3, approved: Check, rejected: X, published: Check, inactive: CircleOff }[status];
  return (
    <Pill icon={Icon} tone={STATUS_TONE[status]}>
      {STATUS_LABEL[status]}
    </Pill>
  );
}
