import type { OrderPartStatus, OrderStatus, WithdrawalStatus } from '@seko/shared';
import { OrderPartStatusLabels, OrderStatusLabels } from '@seko/shared';
import {
  Ban,
  Check,
  CheckCheck,
  Clock3,
  CreditCard,
  Dumbbell,
  Medal,
  Package,
  PackageCheck,
  Shield,
  Shirt,
  Truck,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { TONE_CLASS, type StatusTone } from '@/components/common/StatusBadge';
import { publicFileUrl } from '@/lib/public-files';
import { cn } from '@/lib/utils';

/** Pill with icon + colour + text (board 01: status is never colour alone). */
export function Pill({ icon: Icon, tone, children, className }: { icon: LucideIcon; tone: StatusTone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex h-7 shrink-0 items-center gap-1.5 rounded-pill px-3 text-[13px] font-semibold whitespace-nowrap', TONE_CLASS[tone], className)}>
      <Icon className="size-3.5" strokeWidth={2.4} aria-hidden="true" />
      <span>{children}</span>
    </span>
  );
}

export const ORDER_META: Record<OrderStatus, { icon: LucideIcon; tone: StatusTone }> = {
  pending_payment: { icon: CreditCard, tone: 'warning' },
  paid: { icon: Check, tone: 'primary' },
  processing: { icon: Package, tone: 'primary' },
  shipped: { icon: Truck, tone: 'primary' },
  delivered: { icon: PackageCheck, tone: 'success' },
  cancelled: { icon: Ban, tone: 'danger' },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const m = ORDER_META[status];
  return (
    <Pill icon={m.icon} tone={m.tone}>
      {OrderStatusLabels[status]}
    </Pill>
  );
}

/** Display name of SEKO's own shop (products and order parts without a seller). */
export const SEKO_STORE = 'فروشگاه سِکو';

/** Status of one seller's part of an order. */
export function PartStatusBadge({ status }: { status: OrderPartStatus }) {
  const m = ORDER_META[status];
  return (
    <Pill icon={m.icon} tone={m.tone}>
      {OrderPartStatusLabels[status]}
    </Pill>
  );
}

export const WITHDRAWAL_LABEL: Record<WithdrawalStatus, string> = {
  pending: 'در انتظار بررسی',
  approved: 'واریز شد',
  rejected: 'رد شد',
};
const WITHDRAWAL_META: Record<WithdrawalStatus, { icon: LucideIcon; tone: StatusTone }> = {
  pending: { icon: Clock3, tone: 'warning' },
  approved: { icon: CheckCheck, tone: 'success' },
  rejected: { icon: X, tone: 'danger' },
};

export function WithdrawalStatusBadge({ status }: { status: WithdrawalStatus }) {
  const m = WITHDRAWAL_META[status];
  return (
    <Pill icon={m.icon} tone={m.tone}>
      {WITHDRAWAL_LABEL[status]}
    </Pill>
  );
}

const ART: { bg: string; fg: string; icon: LucideIcon }[] = [
  { bg: 'bg-primary-50', fg: 'text-primary', icon: Medal },
  { bg: 'bg-saffron-50', fg: 'text-saffron', icon: Shirt },
  { bg: 'bg-success-50', fg: 'text-success', icon: Shield },
  { bg: 'bg-surface', fg: 'text-navy', icon: Dumbbell },
];
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/** Board 02 style tinted tile, used when a product/post has no viewable image. */
const KEYWORD_ICON: [RegExp, LucideIcon][] = [
  [/لباس|دوبوک|یونیفرم/, Shirt],
  [/حفاظ|محافظ|هوگو/, Shield],
  [/کمربند|مدال|گواهی/, Medal],
  [/تمرین|میت|طناب|کفش/, Dumbbell],
];

export function ArtTile({ seed, className, children }: { seed: string; className?: string; children?: ReactNode }) {
  const a = ART[hash(seed) % ART.length];
  const Icon = KEYWORD_ICON.find(([re]) => re.test(seed))?.[1] ?? a.icon;
  return (
    <div className={cn('relative grid place-items-center overflow-hidden', a.bg, className)}>
      <Icon className={cn('size-12', a.fg)} strokeWidth={1.6} aria-hidden="true" />
      {children}
    </div>
  );
}

/**
 * A published image (product photo, blog cover) from the token-free `GET /public/files/:id` route (p13), so
 * anonymous visitors see it too. Missing or private files fall back to the tinted placeholder tile.
 */
export function StoredImage({ fileId, seed, alt, className, children }: { fileId?: string; seed: string; alt: string; className?: string; children?: ReactNode }) {
  const [failed, setFailed] = useState<string>();
  if (!fileId || failed === fileId) return <ArtTile seed={seed} className={className}>{children}</ArtTile>;
  return (
    <div className={cn('relative overflow-hidden bg-surface', className)}>
      <img src={publicFileUrl(fileId)} alt={alt} loading="lazy" onError={() => setFailed(fileId)} className="absolute inset-0 size-full object-cover" />
      {children}
    </div>
  );
}

/** Page title row. */
export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export const card = 'rounded-card border border-line/70 bg-white';
