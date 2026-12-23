import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type QueryFilter, type Model, Types, isValidObjectId } from 'mongoose';
import { NotificationType, WalletEntryKind, normalizePersianText } from '@seko/shared';
import type { BookingCreateInput, BookingDto, BookingStatus } from '@seko/shared';
import { Booking, type BookingDocument } from './booking.schema.js';
import { SlotsService } from './slots.service.js';
import { PricingService } from '../pricing/pricing.service.js';
import { CouponsService } from '../coupons/coupons.service.js';
import { Space, type SpaceDocument } from '../spaces/space.schema.js';
import { WalletService } from '../wallet/wallet.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { Payment, type PaymentDocument } from '../payments/payment.schema.js';
import { SettingsService } from '../settings/settings.module.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AuditService } from '../audit/audit.service.js';
import { EarningsService } from '../earnings/earnings.service.js';
import { AppException } from '../common/errors.js';
import { ConsentService } from '../consent/consent.module.js';
import { formatJalali, toPersianDigits } from '@seko/shared';
import type { UserDocument } from '../users/user.schema.js';
import { tehranInstant } from '../training/tehran.js';

export type PayWith = 'wallet' | 'gateway';
export type BookingTab = 'upcoming' | 'past' | 'cancelled';

const notFound = () => new AppException('BOOKING_NOT_FOUND', 'رزرو یافت نشد.', 404);
const holdExpired = () => new AppException('HOLD_EXPIRED', 'مهلت پرداخت این رزرو تمام شده است. دوباره رزرو کنید.', 409);
const notPayable = () => new AppException('BOOKING_NOT_PAYABLE', 'این رزرو در انتظار پرداخت نیست.', 409);
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const HOUR = 3_600_000;

/** Who ended a booking: decides the refund rule and the notification text. */
export type Actor = { id: Types.ObjectId; role: 'customer' | 'owner' | 'admin' | 'system'; auditRole?: string };

@Injectable()
export class BookingsService {
  constructor(
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    @InjectModel(Space.name) private readonly spaces: Model<Space>,
    @InjectModel(Payment.name) private readonly paymentRows: Model<Payment>,
    private readonly slots: SlotsService,
    private readonly pricing: PricingService,
    private readonly coupons: CouponsService,
    private readonly wallet: WalletService,
    private readonly payments: PaymentsService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly earnings: EarningsService,
    private readonly consent: ConsentService,
  ) {}

  // ── dto ────────────────────────────────────────────────────────────────

  toDto(b: BookingDocument): BookingDto {
    return {
      id: b.id,
      spaceId: String(b.spaceId),
      spaceName: b.spaceName,
      clubName: b.clubName,
      customerId: String(b.customerId),
      customerName: b.customerName,
      date: b.date,
      start: b.start,
      end: b.end,
      durationMinutes: b.durationMinutes,
      price: {
        originalPrice: b.price.originalPrice,
        clubDiscount: b.price.clubDiscount,
        couponDiscount: b.price.couponDiscount,
        totalDiscount: b.price.totalDiscount,
        finalPayable: b.price.finalPayable,
        ...(b.price.couponApplied != null ? { couponApplied: b.price.couponApplied } : {}),
        ...(b.price.couponSkippedReason ? { couponSkippedReason: b.price.couponSkippedReason } : {}),
      },
      status: b.status,
      paymentStatus: b.paymentStatus,
      holdExpiresAt: b.holdExpiresAt?.toISOString(),
      refundAmount: b.refundAmount,
      rejectionReason: b.rejectionReason,
      createdAt: b.createdAt.toISOString(),
    };
  }

  // ── create / pay ───────────────────────────────────────────────────────

  /** Reserves the slots, creates the held booking and pays it (wallet) or sends the payer to the gateway. */
  async create(user: UserDocument, input: BookingCreateInput, now = new Date()) {
    this.assertCustomer(user);
    const space = isValidObjectId(input.spaceId) ? await this.spaces.findOne({ _id: input.spaceId, status: 'published' }).exec() : null;
    if (!space) throw new AppException('SPACE_NOT_FOUND', 'فضای تمرینی یافت نشد.', 404);
    if (space.ownerId.equals(user._id)) throw new AppException('OWN_SPACE', 'نمی‌توانید فضای خودتان را رزرو کنید.', 403);

    const id = new Types.ObjectId();
    const units = space.pricingType === 'session' ? 1 : input.units;
    let slot: { end: string; durationMinutes: number };
    try {
      slot = await this.slots.reserve(space, input.date, input.start, units, id, now);
    } catch (e) {
      // Holds past their deadline that the sweep has not reached yet must not block the next customer.
      if (!(e instanceof AppException) || e.code !== 'SLOT_TAKEN') throw e;
      if (!(await this.releaseExpired(now, { spaceId: space._id, date: input.date }))) throw e;
      slot = await this.slots.reserve(space, input.date, input.start, units, id, now);
    }

    const { holdMinutes } = (await this.settings.get()).spaces;
    let quote: Awaited<ReturnType<PricingService['quote']>>;
    let claimedOffer: string | undefined;
    try {
      // The price is always the server's: the client sends no amount, and any extra field is ignored.
      quote = await this.pricing.quote({ spaceId: input.spaceId, date: input.date, start: input.start, units, couponCode: input.couponCode || undefined }, user, now);
      if (input.couponCode && !quote.couponId) {
        // A code that is unusable is an error for the customer (a usable one that simply did not apply, e.g. stacking, is not).
        const r = await this.coupons.resolve(user, input.couponCode, { service: 'space_booking', spaceId: input.spaceId, sportId: space.sportId, originalPrice: quote.breakdown.originalPrice });
        if (!r.ok) throw new AppException(`COUPON_${r.reason.toUpperCase()}`, r.message, 409);
      }
      if (quote.offerId) {
        if (!(await this.pricing.claimOffer(quote.offerId, now))) {
          throw new AppException('PRICE_CHANGED', 'پیشنهاد تخفیفی این ساعت دیگر در دسترس نیست. دوباره تلاش کنید.', 409);
        }
        claimedOffer = quote.offerId;
      }
      // After the slot is reserved and before payment; throws 409 COUPON_EXHAUSTED when the last use was taken meanwhile.
      if (quote.couponId) await this.coupons.redeem(user, quote.couponId, id.toHexString(), quote.breakdown.couponDiscount);
    } catch (e) {
      await this.slots.release(id);
      if (claimedOffer) await this.pricing.restoreOffer(claimedOffer, now);
      throw e;
    }
    const { offerId } = quote;
    const amount = quote.breakdown.finalPayable;
    const item = {
      kind: 'booking' as const,
      key: `${space.id}:${input.date}:${input.start}:${units}`,
      title: `رزرو «${space.name}» — ${toPersianDigits(`${formatJalali(input.date)} ساعت ${input.start}`)}`,
      amount,
      link: `/spaces/${space.id}`,
      once: true,
    };
    let booked = false;
    try {
      // Asked before the booking exists: an unapproved one must never be payable through «ادامهٔ پرداخت».
      return await this.consent.guard(user, item, async () => {
        const booking = await this.bookings.create({
          _id: id,
          spaceId: space._id,
          spaceName: space.name,
          clubName: space.clubName,
          ownerId: space.ownerId,
          customerId: user._id,
          customerName: [user.firstName, user.lastName].filter(Boolean).join(' ') || 'کاربر',
          date: input.date,
          start: input.start,
          end: slot.end,
          durationMinutes: slot.durationMinutes,
          startsAt: tehranInstant(input.date, input.start),
          endsAt: tehranInstant(input.date, slot.end),
          price: quote.breakdown,
          ...(offerId ? { offerId: new Types.ObjectId(offerId) } : {}),
          ...(quote.couponId ? { couponId: new Types.ObjectId(quote.couponId) } : {}),
          status: 'pending',
          paymentStatus: 'unpaid',
          payWith: input.payWith,
          holdExpiresAt: new Date(now.getTime() + holdMinutes * 60_000),
        });
        booked = true;
        try {
          // A free booking (100% off) has nothing to charge: it is settled without a wallet debit or gateway trip.
          if (input.payWith === 'gateway' && amount > 0) return await this.startGateway(user, booking);
          return this.toDto(await this.payFromWallet(user, booking, now));
        } catch (e) {
          // Placing + paying is one step for the customer: a failed first payment leaves no hold behind,
          // unless a parallel request has paid it: then it is the customer's booking.
          const gone = await this.bookings.deleteOne({ _id: id, paymentStatus: 'unpaid' });
          if (gone.deletedCount) booked = false;
          else {
            const paid = await this.bookings.findOne({ _id: id, paymentStatus: 'paid' });
            if (paid) return this.toDto(paid);
          }
          throw e;
        }
      });
    } catch (e) {
      if (!booked) {
        await this.slots.release(id);
        if (offerId) await this.pricing.restoreOffer(offerId, now);
        await this.coupons.release(id.toHexString());
      }
      throw e;
    }
  }

  /** Resumes payment of a held booking. */
  async pay(user: UserDocument, id: string, payWith: PayWith, now = new Date()) {
    const booking = await this.findOwned(user, id);
    if (booking.status !== 'pending' || booking.paymentStatus !== 'unpaid') throw notPayable();
    if (!booking.holdExpiresAt || booking.holdExpiresAt <= now) {
      await this.releaseExpired(now, { _id: booking._id });
      throw holdExpired();
    }
    if (payWith === 'gateway' && booking.price.finalPayable > 0) return this.startGateway(user, booking);
    return this.toDto(await this.payFromWallet(user, booking, now));
  }

  private async startGateway(user: UserDocument, booking: BookingDocument) {
    const { redirectUrl } = await this.payments.start(user, {
      purpose: 'space_booking',
      amount: booking.price.finalPayable,
      refId: booking.id,
      description: `رزرو فضای تمرینی «${booking.spaceName}» — ${booking.date} ساعت ${booking.start}`,
    });
    return { booking: this.toDto(booking), redirectUrl };
  }

  private async payFromWallet(user: UserDocument, booking: BookingDocument, now: Date): Promise<BookingDocument> {
    if (booking.price.finalPayable > 0) {
      await this.wallet.debit(user._id, booking.price.finalPayable, {
        kind: WalletEntryKind.SpaceBooking,
        description: `رزرو فضای «${booking.spaceName}» — ${booking.date} ساعت ${booking.start}`,
        idempotencyKey: `booking:${booking.id}:pay`,
        ref: { type: 'booking', id: booking.id },
      });
    }
    const paid = await this.markPaid(booking, { payWith: 'wallet' }, now);
    if (paid) return paid;
    const current = (await this.bookings.findById(booking._id))!;
    // A wallet-paid booking (paidAt, no paymentId) consumed this very debit (same idempotency key): a parallel request won.
    if (current.paidAt && current.paymentStatus === 'paid' && !current.paymentId) return current;
    // Expired, cancelled or paid by the gateway in the meantime: the wallet money goes back.
    if (booking.price.finalPayable > 0) {
      await this.wallet.credit(user._id, booking.price.finalPayable, {
        kind: WalletEntryKind.SpaceRefund,
        description: `بازگشت وجه رزرو «${booking.spaceName}»`,
        idempotencyKey: `booking:${booking.id}:revert`,
        ref: { type: 'booking', id: booking.id },
      });
    }
    throw current.paymentStatus === 'paid' ? notPayable() : holdExpired();
  }

  /** pending/unpaid → paid (confirmed, or pending when the owner must confirm). One winner under concurrency. */
  private async markPaid(booking: BookingDocument, extra: { payWith: PayWith; paymentId?: Types.ObjectId }, now: Date): Promise<BookingDocument | null> {
    const { ownerConfirmation } = (await this.settings.get()).spaces;
    const { commissionPercent, commissionAmount, ownerEarning } = await this.earnings.quote(booking);
    const filter: QueryFilter<Booking> = { _id: booking._id, status: 'pending', paymentStatus: 'unpaid' };
    // A wallet payer is on the page and may not use an expired hold; a gateway payment already took the money.
    if (extra.payWith === 'wallet') filter.holdExpiresAt = { $gt: now };
    const paid = await this.bookings.findOneAndUpdate(
      filter,
      {
        $set: { paymentStatus: 'paid', status: ownerConfirmation ? 'pending' : 'confirmed', paidAt: now, commissionPercent, commissionAmount, ownerEarning, payWith: extra.payWith, ...(extra.paymentId ? { paymentId: extra.paymentId } : {}) },
        $unset: { holdExpiresAt: '' },
      },
      { returnDocument: 'after' },
    );
    if (!paid) return null;
    await this.earnings.record(paid);
    const link = '/bookings';
    const when = `${paid.date} ساعت ${paid.start}`;
    this.notifications.notifyQuietly([paid.customerId], {
      type: NotificationType.BookingCreated,
      title: ownerConfirmation ? `رزرو «${paid.spaceName}» پرداخت شد و منتظر تأیید است.` : `رزرو «${paid.spaceName}» برای ${when} ثبت شد.`,
      link,
      data: { bookingId: paid.id },
    });
    this.notifications.notifyQuietly([paid.ownerId], {
      type: NotificationType.BookingCreated,
      title: `رزرو جدید برای «${paid.spaceName}» — ${when}`,
      link: '/club/bookings',
      data: { bookingId: paid.id },
    });
    return paid;
  }

  /** Payment handler for purpose `space_booking` (idempotent). */
  async onPaymentPaid(payment: PaymentDocument) {
    const booking = payment.refId && isValidObjectId(payment.refId) ? await this.bookings.findById(payment.refId) : null;
    if (!booking) return;
    const paid = await this.markPaid(booking, { payWith: 'gateway', paymentId: payment._id }, new Date());
    if (paid) return;
    const current = await this.bookings.findById(booking._id);
    if (current?.paymentId?.equals(payment._id)) return;
    // The hold was released or the booking paid another way: the money must not be lost.
    await this.wallet.credit(payment.userId, payment.amount, {
      kind: WalletEntryKind.SpaceRefund,
      description: `بازگشت وجه پرداخت رزرو «${booking.spaceName}»`,
      idempotencyKey: `payment-refund:${payment.id}`,
      ref: { type: 'booking', id: booking.id },
    });
  }

  // ── cancel / reject ────────────────────────────────────────────────────

  /** Customer cancellation: free until `freeCancelHours` before the start, no refund after that, never after the start. */
  async cancel(user: UserDocument, id: string, reason?: string, now = new Date()): Promise<BookingDto> {
    const booking = await this.findOwned(user, id);
    const { freeCancelHours } = (await this.settings.get()).spaces;
    const done = await this.end(
      { _id: booking._id, status: { $in: ['pending', 'confirmed'] }, startsAt: { $gt: now } },
      'cancelled',
      { id: user._id, role: 'customer' },
      (b) => (now.getTime() <= b.startsAt.getTime() - freeCancelHours * HOUR ? b.price.finalPayable : 0),
      reason,
      now,
    );
    if (!done) {
      throw new AppException(
        'BOOKING_NOT_CANCELLABLE',
        booking.startsAt <= now && ['pending', 'confirmed'].includes(booking.status) ? 'زمان رزرو شروع شده است و دیگر قابل لغو نیست.' : 'این رزرو قابل لغو نیست.',
        409,
      );
    }
    return this.toDto(done);
  }

  /**
   * Moves a booking to `cancelled`/`rejected` with a conditional update (one winner), frees its slots, refunds
   * `refund(booking)` to the wallet when it was paid, and notifies the other side. Returns null when it did not match.
   */
  async end(
    filter: QueryFilter<Booking>,
    to: 'cancelled' | 'rejected',
    actor: Actor,
    refund: (b: BookingDocument) => number,
    reason?: string,
    now = new Date(),
  ): Promise<BookingDocument | null> {
    const set: Record<string, unknown> = { status: to, cancelledAt: now };
    if (reason) set[to === 'rejected' ? 'rejectionReason' : 'cancelReason'] = reason;
    let moved: BookingDocument | null = null;
    while (!moved) {
      const cur = await this.bookings.findOne(filter).exec();
      if (!cur) return null;
      // What is owed is stored with the status change, so a crash before the credit is finished by `repairRefunds`.
      const owed = cur.paymentStatus === 'paid' ? { refundAmount: Math.min(refund(cur), cur.price.finalPayable) } : {};
      // A payment landing in between changes `paymentStatus`: read again.
      moved = await this.bookings.findOneAndUpdate(
        { $and: [filter, { _id: cur._id, paymentStatus: cur.paymentStatus }] },
        { $set: { ...set, ...owed }, $unset: { holdExpiresAt: '' } },
        { returnDocument: 'after' },
      );
    }
    await this.slots.release(moved._id);
    if (moved.offerId && moved.paymentStatus !== 'paid') await this.pricing.restoreOffer(moved.offerId, now);
    // The coupon use is given back only when the booking never got paid; after payment it stays used (also on refund).
    if (moved.couponId && moved.paymentStatus !== 'paid') await this.coupons.release(moved.id);

    const result = (moved.refundAmount ?? 0) > 0 ? await this.payRefund(moved) : moved;

    const when = `${moved.date} ساعت ${moved.start}`;
    if (actor.role === 'customer') {
      this.notifications.notifyQuietly([moved.ownerId], {
        type: NotificationType.BookingCancelled,
        title: `رزرو «${moved.spaceName}» (${when}) توسط مشتری لغو شد.`,
        link: '/club/bookings',
        data: { bookingId: moved.id },
      });
    } else if (actor.role !== 'system' || moved.paymentStatus === 'paid') {
      const text = to === 'rejected' ? 'رد شد' : 'لغو شد';
      this.notifications.notifyQuietly([moved.customerId], {
        type: to === 'rejected' ? NotificationType.BookingRejected : NotificationType.BookingCancelled,
        title: `رزرو «${moved.spaceName}» (${when}) ${text}.${result.refundAmount ? ' مبلغ پرداختی به کیف پول برگشت.' : ''}${reason ? ` دلیل: ${reason}` : ''}`,
        link: '/bookings',
        data: { bookingId: moved.id },
      });
    }
    return result;
  }

  /** Credits what a cancelled booking owes, then marks it refunded. Safe to repeat. */
  private async payRefund(b: BookingDocument): Promise<BookingDocument> {
    await this.wallet.credit(b.customerId, b.refundAmount!, {
      kind: WalletEntryKind.SpaceRefund,
      description: `بازگشت وجه رزرو «${b.spaceName}»`,
      idempotencyKey: `booking:${b.id}:refund`,
      ref: { type: 'booking', id: b.id },
    });
    const done = (await this.bookings.findOneAndUpdate({ _id: b._id }, { $set: { paymentStatus: 'refunded' } }, { returnDocument: 'after' }))!;
    await this.earnings.voidForBooking(b._id);
    return done;
  }

  /** Finishes refunds a crash interrupted. Returns how many. */
  async repairRefunds(): Promise<number> {
    const due = await this.bookings.find({ status: { $in: ['cancelled', 'rejected'] }, paymentStatus: 'paid', refundAmount: { $gt: 0 } }).limit(500).exec();
    for (const b of due) {
      await this.slots.release(b._id);
      await this.payRefund(b);
    }
    return due.length;
  }

  // ── reads ──────────────────────────────────────────────────────────────

  async findOwned(user: UserDocument, id: string): Promise<BookingDocument> {
    const b = isValidObjectId(id) ? await this.bookings.findOne({ _id: id, customerId: user._id }).exec() : null;
    if (!b) throw notFound();
    return b;
  }

  async get(user: UserDocument, id: string) {
    return this.toDto(await this.findOwned(user, id));
  }

  async listMine(user: UserDocument, q: { status?: BookingStatus; tab?: BookingTab; page: number; pageSize: number }, now = new Date()) {
    const filter: QueryFilter<Booking> = { customerId: user._id };
    if (q.status) filter.status = q.status;
    if (q.tab === 'upcoming') Object.assign(filter, { status: { $in: ['pending', 'confirmed'] }, endsAt: { $gte: now } });
    if (q.tab === 'past') Object.assign(filter, { $or: [{ status: 'completed' }, { status: { $in: ['pending', 'confirmed'] }, endsAt: { $lt: now } }] });
    if (q.tab === 'cancelled') filter.status = { $in: ['cancelled', 'rejected'] };
    const sort = q.tab === 'upcoming' ? { startsAt: 1 as const } : { startsAt: -1 as const };
    return this.page(filter, sort, q);
  }

  async page(filter: QueryFilter<Booking>, sort: Record<string, 1 | -1>, q: { page: number; pageSize: number }) {
    const [rows, total] = await Promise.all([
      this.bookings.find(filter).sort({ ...sort, _id: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).exec(),
      this.bookings.countDocuments(filter),
    ]);
    return { items: rows.map((b) => this.toDto(b)), total, page: q.page, pageSize: q.pageSize };
  }

  // ── owner / admin ──────────────────────────────────────────────────────

  private async ownedBy(owner: UserDocument, id: string): Promise<BookingDocument> {
    const b = isValidObjectId(id) ? await this.bookings.findOne({ _id: id, ownerId: owner._id }).exec() : null;
    if (!b) throw notFound();
    return b;
  }

  private ownerActor(owner: UserDocument): Actor {
    const approved = owner.roles.filter((r) => r.status === 'approved').map((r) => r.role);
    return { id: owner._id, role: 'owner', auditRole: approved.includes('club_manager') ? 'club_manager' : 'coach' };
  }

  /** Paid bookings of the caller's spaces (unpaid holds are not the owner's business). */
  async listOwner(owner: UserDocument, q: { status?: BookingStatus; spaceId?: string; page: number; pageSize: number }) {
    const filter: QueryFilter<Booking> = { ownerId: owner._id, paymentStatus: { $in: ['paid', 'refunded'] } };
    if (q.status) filter.status = q.status;
    if (q.spaceId) {
      if (!isValidObjectId(q.spaceId)) return { items: [], total: 0, page: q.page, pageSize: q.pageSize };
      filter.spaceId = new Types.ObjectId(q.spaceId);
    }
    return this.page(filter, { startsAt: -1 }, q);
  }

  async confirm(owner: UserDocument, id: string): Promise<BookingDto> {
    const b = await this.ownedBy(owner, id);
    const done = await this.bookings.findOneAndUpdate(
      { _id: b._id, status: 'pending', paymentStatus: 'paid' },
      { $set: { status: 'confirmed' } },
      { returnDocument: 'after' },
    );
    if (!done) throw new AppException('BOOKING_STATE_CONFLICT', 'فقط رزرو پرداخت‌شده و در انتظار تأیید را می‌توان تأیید کرد.', 409);
    await this.record(this.ownerActor(owner), 'booking.confirm', id, { status: { before: 'pending', after: 'confirmed' } });
    this.notifications.notifyQuietly([done.customerId], {
      type: NotificationType.BookingConfirmed,
      title: `رزرو «${done.spaceName}» برای ${done.date} ساعت ${done.start} تأیید شد.`,
      link: '/bookings',
      data: { bookingId: done.id },
    });
    return this.toDto(done);
  }

  /** Owner rejects (or cancels) a paid booking before its start: always a full refund. */
  async reject(owner: UserDocument, id: string, reason: string, now = new Date()): Promise<BookingDto> {
    const b = await this.ownedBy(owner, id);
    const actor = this.ownerActor(owner);
    const done = await this.end(
      { _id: b._id, status: { $in: ['pending', 'confirmed'] }, paymentStatus: 'paid', startsAt: { $gt: now } },
      'rejected',
      actor,
      (x) => x.price.finalPayable,
      reason,
      now,
    );
    if (!done) throw new AppException('BOOKING_STATE_CONFLICT', 'این رزرو دیگر قابل رد کردن نیست.', 409);
    await this.record(actor, 'booking.reject', id, { status: { before: b.status, after: 'rejected' }, rejectionReason: { before: null, after: reason } });
    return this.toDto(done);
  }

  async listAdmin(q: { status?: BookingStatus; q?: string; page: number; pageSize: number }) {
    const filter: QueryFilter<Booking> = this.searchFilter(q.q);
    if (q.status) filter.status = q.status;
    return this.page(filter, { createdAt: -1 }, q);
  }

  async adminCancel(admin: UserDocument, id: string, reason?: string): Promise<BookingDto> {
    const b = isValidObjectId(id) ? await this.bookings.findById(id).exec() : null;
    if (!b) throw notFound();
    const actor: Actor = { id: admin._id, role: 'admin', auditRole: 'super_admin' };
    const done = await this.end({ _id: b._id, status: { $in: ['pending', 'confirmed'] } }, 'cancelled', actor, (x) => x.price.finalPayable, reason);
    if (!done) throw new AppException('BOOKING_STATE_CONFLICT', 'این رزرو قابل لغو نیست.', 409);
    await this.record(actor, 'booking.admin_cancel', id, { status: { before: b.status, after: 'cancelled' }, ...(reason ? { cancelReason: { before: null, after: reason } } : {}) });
    return this.toDto(done);
  }

  // ── expiry (called by the job) ─────────────────────────────────────────

  /**
   * Cancels unpaid holds past their deadline and frees their slots. `extra` narrows it (one space/date, one booking).
   * Every booking is a conditional update, so overlapping runs are safe. Returns how many holds were released.
   */
  async releaseExpired(now: Date, extra: QueryFilter<Booking> = {}): Promise<number> {
    const due = await this.bookings.find({ status: 'pending', paymentStatus: 'unpaid', holdExpiresAt: { $lte: now }, ...extra }).limit(500).exec();
    let n = 0;
    for (const b of due) {
      // A failed gateway payment for this booking is remembered on the booking.
      const failed = b.payWith === 'gateway' && !!(await this.paymentRows.exists({ refId: b.id, status: { $in: ['failed', 'expired'] } }));
      const moved = await this.bookings.findOneAndUpdate(
        { _id: b._id, status: 'pending', paymentStatus: 'unpaid', holdExpiresAt: { $lte: now } },
        { $set: { status: 'cancelled', cancelledAt: now, ...(failed ? { paymentStatus: 'failed' } : {}) }, $unset: { holdExpiresAt: '' } },
      );
      if (!moved) continue;
      await this.slots.release(b._id);
      if (b.offerId) await this.pricing.restoreOffer(b.offerId, now);
      if (b.couponId) await this.coupons.release(b.id);
      n++;
    }
    return n;
  }

  /** Confirmed bookings whose end time has passed become `completed`. Returns how many. */
  async completeEnded(now: Date): Promise<number> {
    const due = await this.bookings.find({ status: 'confirmed', endsAt: { $lte: now } }).limit(500).exec();
    let n = 0;
    for (const b of due) {
      const moved = await this.bookings.findOneAndUpdate({ _id: b._id, status: 'confirmed', endsAt: { $lte: now } }, { $set: { status: 'completed' } });
      if (!moved) continue;
      n++;
      this.notifications.notifyQuietly([b.customerId], {
        type: NotificationType.BookingCompleted,
        title: `رزرو «${b.spaceName}» (${b.date} ساعت ${b.start}) انجام شد.`,
        link: '/bookings',
        data: { bookingId: b.id },
      });
    }
    return n;
  }

  /** Paid bookings the owner never confirmed before the start are cancelled with a full refund. Returns how many. */
  async cancelUnconfirmed(now: Date): Promise<number> {
    const due = await this.bookings.find({ status: 'pending', paymentStatus: 'paid', startsAt: { $lte: now } }).limit(500).exec();
    let n = 0;
    for (const b of due) {
      const done = await this.end(
        { _id: b._id, status: 'pending', paymentStatus: 'paid', startsAt: { $lte: now } },
        'cancelled',
        { id: b.ownerId, role: 'system' },
        (x) => x.price.finalPayable,
        'مالک پیش از شروع رزرو را تأیید نکرد.',
        now,
      );
      if (done) n++;
    }
    return n;
  }

  // ── helpers shared with the owner / admin services ─────────────────────

  assertCustomer(user: UserDocument) {
    if (user.roles.some((r) => r.role === 'super_admin' && r.status === 'approved')) {
      throw new AppException('FORBIDDEN', 'مدیر کل نمی‌تواند رزرو انجام دهد.', 403);
    }
  }

  record(actor: Actor, action: string, id: string, changes: Record<string, { before: unknown; after: unknown }>) {
    return this.audit.record({ actorId: String(actor.id), actorRole: actor.auditRole ?? actor.role, action, entity: 'booking', entityId: id, changes });
  }

  searchFilter(q?: string): QueryFilter<Booking> {
    if (!q) return {};
    const rx = { $regex: escapeRegex(normalizePersianText(q)), $options: 'i' };
    return { $or: [{ spaceName: rx }, { customerName: rx }] };
  }

  get bookingModel() {
    return this.bookings;
  }

  space(id: Types.ObjectId): Promise<SpaceDocument | null> {
    return this.spaces.findById(id).exec();
  }
}
