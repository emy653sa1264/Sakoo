import { Injectable, Logger, Module } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { OnEvent } from '@nestjs/event-emitter';
import { type Connection, Types } from 'mongoose';
import { type CoachShareKind, type CoachShareRule, toPersianDigits } from '@seko/shared';
import { SettingsService } from '../settings/settings.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { WalletService } from '../wallet/wallet.service.js';
import { DomainEvents, type OrderStatusChangedEvent } from '../notifications/domain-events.js';
import { ClubEvents, type ClubMembershipStatusChangedEvent } from '../pro-clubs/membership.schema.js';

/** A coach–student link must be this old before purchases pay the coach a share. */
export const MIN_LINK_AGE_DAYS = 7;

const faToman = (n: number) => `${toPersianDigits(n.toLocaleString('en-US')).replace(/,/g, '٬')} تومان`;

/** The share (Toman) a rule yields on `amount`: floor of the percent, or the fixed amount; never more than the purchase. */
export function shareOf(rule: CoachShareRule, amount: number): number {
  if (!rule.enabled || amount <= 0) return 0;
  const raw = rule.mode === 'percent' ? Math.floor((amount * rule.value) / 100) : rule.value;
  return Math.min(raw, amount);
}

/**
 * What SEKO actually keeps of an order: the subtotal of its own delivered parts plus the commission on delivered seller parts
 * (subtotal minus the seller's payout). Cancelled or refunded parts and the sellers' own money never fund a coach share.
 */
export function platformKept(parts: { subtotal: number; status: string; sellerId?: unknown; payout?: number }[] | undefined): number {
  let kept = 0;
  for (const part of parts ?? []) {
    if (part.status !== 'delivered') continue;
    kept += part.sellerId ? Math.max(0, part.subtotal - (part.payout ?? part.subtotal)) : part.subtotal;
  }
  return kept;
}

/** Splits `total` equally between `n` people; the remainder goes to the first ones, one Toman each. */
export function splitEqually(total: number, n: number): number[] {
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

export interface PurchaseInfo {
  kind: CoachShareKind;
  /** The user who paid (a student, or a parent paying for a child). */
  payerId: Types.ObjectId;
  /** Unique id of the purchase (order / membership). */
  refId: string;
  refType: string;
  title: string;
  amount: number;
}

/**
 * Coach revenue share. When a student (or a parent of one) completes a purchase, the buyer's active coaches are credited
 * the share the admin configured for that kind of purchase. Every credit is a ledger entry (`coach_share`) naming the
 * reason, the purchase, its amount and the share, and is idempotent per purchase × coach. Funded by the platform.
 */
@Injectable()
export class CoachShareService {
  private readonly log = new Logger(CoachShareService.name);

  constructor(
    private readonly settings: SettingsService,
    private readonly wallet: WalletService,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  private col(name: string) {
    return this.connection.collection(name);
  }

  /** Students the payer buys for: themselves when a student, plus their linked children. */
  private async studentsOf(payerId: Types.ObjectId): Promise<Types.ObjectId[]> {
    const children = await this.col('parent_links').find({ parentId: payerId }).toArray();
    const ids = children.map((c) => c.studentId as Types.ObjectId);
    const self = await this.col('users').findOne({ _id: payerId, 'roles.role': 'student' }, { projection: { _id: 1 } });
    return self ? [payerId, ...ids] : ids;
  }

  /** Credits the buyer's coaches; returns how many coaches were credited. */
  async onPurchase(p: PurchaseInfo): Promise<number> {
    const rule = (await this.settings.get()).coachShare[p.kind];
    const total = rule ? shareOf(rule, p.amount) : 0;
    if (!total) return 0;
    const students = await this.studentsOf(p.payerId);
    if (!students.length) return 0;
    // Only established links earn a share (a student cannot link a throw-away coach and buy at once).
    const olderThan = new Date(Date.now() - MIN_LINK_AGE_DAYS * 86_400_000);
    const links = await this.col('coach_links')
      .find({
        studentId: { $in: students },
        status: 'active',
        // Links made before `activatedAt` existed fall back to their creation time.
        $or: [{ activatedAt: { $lte: olderThan } }, { activatedAt: { $exists: false }, createdAt: { $lte: olderThan } }],
      })
      .sort({ createdAt: 1, _id: 1 })
      .toArray();
    const linked = [...new Map(links.map((l) => [String(l.coachId), l.coachId as Types.ObjectId])).values()].filter((c) => !c.equals(p.payerId));
    if (!linked.length) return 0;
    const approved = await this.col('users')
      .find({ _id: { $in: linked }, roles: { $elemMatch: { role: 'coach', status: 'approved' } } }, { projection: { _id: 1 } })
      .toArray();
    const ok = new Set(approved.map((u) => String(u._id)));
    const coachIds = linked.filter((c) => ok.has(String(c)));
    if (!coachIds.length) return 0;
    const parts = splitEqually(total, coachIds.length);
    let paid = 0;
    for (const [i, coachId] of coachIds.entries()) {
      const amount = parts[i]!;
      if (!amount) continue;
      await this.wallet.credit(coachId, amount, {
        kind: 'coach_share',
        description: `سهم مربی از «${p.title}» — مبلغ خرید ${faToman(p.amount)}، سهم شما ${faToman(amount)}`,
        idempotencyKey: `coach-share:${p.kind}:${p.refId}:${String(coachId)}`,
        ref: { type: p.refType, id: p.refId },
      });
      paid++;
    }
    return paid;
  }

  private async safely(what: string, fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (e) {
      this.log.error(`coach share (${what}) failed: ${e}`);
    }
  }

  /** A shop order counts once it is delivered in full. */
  @OnEvent(DomainEvents.OrderStatusChanged, { async: true })
  onOrder(e: OrderStatusChangedEvent) {
    if (e.status !== 'delivered') return;
    return this.safely(`order ${e.number}`, async () => {
      const order = await this.col('orders').findOne({ _id: new Types.ObjectId(e.orderId) });
      if (!order) return;
      await this.onPurchase({
        kind: 'shop_order',
        payerId: new Types.ObjectId(e.userId),
        refId: e.orderId,
        refType: 'order',
        title: `سفارش ${e.number} فروشگاه`,
        amount: platformKept(order.parts as { subtotal: number; status: string; sellerId?: unknown; payout?: number }[] | undefined),
      });
    });
  }

  /** A club membership fee counts once its payment has been received. */
  @OnEvent(ClubEvents.MembershipStatusChanged, { async: true })
  onMembership(e: ClubMembershipStatusChangedEvent) {
    if (e.status !== 'video_pending') return;
    return this.safely(`membership ${e.membershipId}`, async () => {
      const m = await this.col('clubmemberships').findOne({ _id: new Types.ObjectId(e.membershipId) });
      const pay = m?.payment as { amount?: number; status?: string } | undefined;
      if (!m || !pay?.amount || pay.status !== 'paid') return;
      const club = await this.col('proclubs').findOne({ _id: new Types.ObjectId(e.clubId) });
      await this.onPurchase({
        kind: 'club_fee',
        payerId: new Types.ObjectId(e.userId),
        refId: e.membershipId,
        refType: 'club_membership',
        title: `عضویت ${(club?.title as string | undefined) ?? 'باشگاه'}`,
        amount: pay.amount,
      });
    });
  }
}

@Module({ imports: [WalletModule], providers: [CoachShareService], exports: [CoachShareService] })
export class CoachShareModule {}
