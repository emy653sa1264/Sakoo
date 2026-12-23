import { Injectable, Logger, Module } from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule } from '@nestjs/mongoose';
import { OnEvent } from '@nestjs/event-emitter';
import { type Connection, type Model, Types } from 'mongoose';
import { type CoachShareKind, shareOf, toPersianDigits } from '@seko/shared';
import { RevenueService } from '../revenue/revenue.module.js';
import { UsersModule } from '../users/users.module.js';
import { RevenueBeneficiary, RevenueBeneficiarySchema } from './revenue-beneficiary.schema.js';
import { RevenueShareController } from './revenue-share.controller.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { WalletService } from '../wallet/wallet.service.js';
import { DomainEvents, type OrderStatusChangedEvent } from '../notifications/domain-events.js';
import { ClubEvents, type ClubMembershipStatusChangedEvent } from '../pro-clubs/membership.schema.js';

/** A coach–student link must be this old before purchases pay the coach a share. */
export const MIN_LINK_AGE_DAYS = 7;

const faToman = (n: number) => `${toPersianDigits(n.toLocaleString('en-US')).replace(/,/g, '٬')} تومان`;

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

type OrderPartSum = { subtotal: number; status: string; sellerId?: unknown; payout?: number };

/** The price of the delivered parts of an order. */
export const deliveredTotal = (parts: OrderPartSum[] | undefined) => (parts ?? []).filter((p) => p.status === 'delivered').reduce((n, p) => n + p.subtotal, 0);

/** Splits `total` equally between `n` people; the remainder goes to the first ones, one Toman each. */
export function splitEqually(total: number, n: number): number[] {
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/**
 * Scales raw shares down proportionally (flooring) when together they would exceed `base`, so one purchase never pays out
 * more than it earned. Shares that already fit are returned untouched.
 */
export function allocate(base: number, entries: { key: string; raw: number }[]): Record<string, number> {
  const total = entries.reduce((n, e) => n + e.raw, 0);
  return Object.fromEntries(entries.map((e) => [e.key, total > base ? Math.floor((e.raw * base) / total) : e.raw]));
}

export interface PurchaseInfo {
  kind: CoachShareKind;
  /** The user who paid (a student, or a parent paying for a child). */
  payerId: Types.ObjectId;
  /** Unique id of the purchase (order / membership). */
  refId: string;
  refType: string;
  /** Tells repeated purchases of one reference apart (a club joined again after a refund); defaults to `refId`. */
  key?: string;
  title: string;
  amount: number;
  /** Shop orders: the full price delivered. The coach's percent is of this, never more than `amount`. */
  gross?: number;
  /** Shop orders pay only the coach whose store link brought the buyer. */
  referrerId?: Types.ObjectId;
}

/**
 * Revenue shares. When a student (or a parent of one) completes a purchase, the buyer's active coaches are credited
 * the share the admin configured for that kind of purchase. Every credit is a ledger entry (`coach_share`) naming the
 * reason, the purchase, its amount and the share, and is idempotent per purchase × coach. Funded by the platform.
 */
@Injectable()
export class CoachShareService {
  private readonly log = new Logger(CoachShareService.name);

  constructor(
    private readonly revenue: RevenueService,
    private readonly wallet: WalletService,
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(RevenueBeneficiary.name) private readonly model: Model<RevenueBeneficiary>,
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

  /** The buyer's coaches who qualify for a share (established link, approved coach, not the payer). */
  private async eligibleCoaches(payerId: Types.ObjectId): Promise<Types.ObjectId[]> {
    const students = await this.studentsOf(payerId);
    if (!students.length) return [];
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
    const linked = [...new Map(links.map((l) => [String(l.coachId), l.coachId as Types.ObjectId])).values()].filter((c) => !c.equals(payerId));
    if (!linked.length) return [];
    const approved = await this.col('users')
      .find({ _id: { $in: linked }, roles: { $elemMatch: { role: 'coach', status: 'approved' } } }, { projection: { _id: 1 } })
      .toArray();
    const ok = new Set(approved.map((u) => String(u._id)));
    return linked.filter((c) => ok.has(String(c)));
  }

  /**
   * Credits the buyer's coaches and every active revenue beneficiary; returns how many coaches were credited.
   * The shares of one purchase never add up to more than `amount`: if the rules would, all are scaled down proportionally.
   */
  async onPurchase(p: PurchaseInfo): Promise<number> {
    const gross = p.gross ?? p.amount;
    const club = p.kind === 'club_fee';
    const { coach: coachRaw, judges } = await this.revenue.split(club ? 'club' : 'store', gross);
    /** What may be shared out: the platform's side of an order, or a club fee without the judges' part. */
    const base = p.amount - judges;
    let coachIds = coachRaw ? await this.eligibleCoaches(p.payerId) : [];
    if (p.kind === 'shop_order') coachIds = coachIds.filter((c) => !!p.referrerId?.equals(c));
    const bens = (await this.model.find({ active: true }).sort({ createdAt: 1, _id: 1 }).lean())
      .map((b) => ({ b, raw: b.rules?.[p.kind] ? shareOf(b.rules[p.kind]!, p.amount) : 0 }))
      .filter((x) => x.raw > 0);
    const alloc = allocate(base, [
      ...(coachIds.length ? [{ key: 'coach', raw: coachRaw }] : []),
      ...bens.map((x) => ({ key: String(x.b._id), raw: x.raw })),
    ]);

    const paid = await this.creditCoaches(coachIds, alloc.coach ?? 0, p);
    let shared = 0;
    for (const { b } of bens) {
      const amount = alloc[String(b._id)] ?? 0;
      if (!amount) continue;
      try {
        await this.wallet.credit(b.userId, amount, {
          kind: 'revenue_share',
          description: `سهم‌بری «${b.name}» از «${p.title}» — مبلغ خرید ${faToman(p.amount)}، سهم شما ${faToman(amount)}`,
          idempotencyKey: `revenue-share:${p.kind}:${p.key ?? p.refId}:${String(b._id)}`,
          ref: { type: p.refType, id: p.refId },
        });
        shared += amount;
      } catch (e) {
        // One beneficiary's failure must not block the others.
        this.log.error(`revenue share (${b.name}, ${p.refId}) failed: ${e}`);
      }
    }
    await this.revenue.record({
      service: club ? 'club' : 'store',
      ref: { type: p.refType, id: p.refId },
      key: p.key,
      gross,
      coach: coachIds.length ? (alloc.coach ?? 0) : 0,
      judges,
      // The sellers' own money (the price minus what SEKO keeps) and the beneficiaries.
      others: gross - p.amount + shared,
    });
    return paid;
  }

  /** Credits `total`, split equally, to the given coaches; idempotent per purchase x coach. */
  private async creditCoaches(coachIds: Types.ObjectId[], total: number, p: Omit<PurchaseInfo, 'kind'> & { kind: string }): Promise<number> {
    if (!coachIds.length) return 0;
    let paid = 0;
    const parts = splitEqually(total, coachIds.length);
    for (const [i, coachId] of coachIds.entries()) {
      const amount = parts[i]!;
      if (!amount) continue;
      await this.wallet.credit(coachId, amount, {
        kind: 'coach_share',
        description: `سهم مربی از «${p.title}» — مبلغ خرید ${faToman(p.gross ?? p.amount)}، سهم شما ${faToman(amount)}`,
        idempotencyKey: `coach-share:${p.kind}:${p.key ?? p.refId}:${String(coachId)}`,
        ref: { type: p.refType, id: p.refId },
      });
      paid++;
    }
    return paid;
  }

  /**
   * A fee of an activity the platform runs: the payer's coaches share the rule's part (or `share`, when it was fixed at
   * the time of sale) and the sale is recorded. Throws when a credit fails; safe to repeat.
   */
  async payFee(service: 'challenge' | 'league' | 'competition', p: Omit<PurchaseInfo, 'kind' | 'gross' | 'referrerId'>, share?: number) {
    const coach = share ?? (await this.revenue.split(service, p.amount)).coach;
    const coachIds = coach ? await this.eligibleCoaches(p.payerId) : [];
    await this.creditCoaches(coachIds, coach, { ...p, kind: `${service}_fee` });
    await this.revenue.record({ service, ref: { type: p.refType, id: p.refId }, gross: p.amount, coach: coachIds.length ? coach : 0 });
  }

  /** `payFee` right after a purchase, which it must never fail. */
  onFee(...args: Parameters<CoachShareService['payFee']>) {
    return this.safely(`${args[0]} ${args[1].refId}`, () => this.payFee(...args));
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
        amount: platformKept(order.parts as OrderPartSum[] | undefined),
        gross: deliveredTotal(order.parts as OrderPartSum[] | undefined),
        referrerId: order.referrerId as Types.ObjectId | undefined,
      });
    });
  }

  /** A club membership fee counts once its payment has been received. */
  @OnEvent(ClubEvents.MembershipStatusChanged, { async: true })
  onMembership(e: ClubMembershipStatusChangedEvent) {
    if (e.status !== 'video_pending') return;
    return this.safely(`membership ${e.membershipId}`, async () => {
      const m = await this.col('clubmemberships').findOne({ _id: new Types.ObjectId(e.membershipId) });
      const pay = m?.payment as { amount?: number; status?: string; trackId?: string } | undefined;
      if (!m || !pay?.amount || pay.status !== 'paid') return;
      const club = await this.col('proclubs').findOne({ _id: new Types.ObjectId(e.clubId) });
      await this.onPurchase({
        kind: 'club_fee',
        payerId: new Types.ObjectId(e.userId),
        refId: e.membershipId,
        refType: 'club_membership',
        key: `${e.membershipId}:${pay.trackId}`,
        title: `عضویت ${(club?.title as string | undefined) ?? 'باشگاه'}`,
        amount: pay.amount,
      });
    });
  }
}

@Module({
  imports: [MongooseModule.forFeature([{ name: RevenueBeneficiary.name, schema: RevenueBeneficiarySchema }]), WalletModule, UsersModule],
  providers: [CoachShareService],
  controllers: [RevenueShareController],
  exports: [CoachShareService],
})
export class CoachShareModule {}
