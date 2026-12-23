import { EventEmitter2 } from '@nestjs/event-emitter';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, type QueryFilter, Types, isValidObjectId } from 'mongoose';
import { CompetitionStatus, WalletEntryKind, categorize } from '@seko/shared';
import type { CategoryConfig, CategoryDto, RegisterInput, RegisterResultDto, RegistrationDto, SkillLevel } from '@seko/shared';
import {
  Competition,
  CompetitionBracket,
  CompetitionCategory,
  type CompetitionCategoryDocument,
  type CompetitionDocument,
  CompetitionMatch,
  CompetitionRegistration,
  type CompetitionRegistrationDocument,
} from './competition.schema.js';
import { type Actor, actorOf, competitionNotFound, fullName, hasRole, invalidState, isDup, registrationNotFound, oneOf } from './competitions.helpers.js';
import { CompetitionsService, type Page } from './competitions.service.js';
import { CardsService } from './cards.service.js';
import { CompetitionEarningsService } from './competition-earnings.service.js';
import { ParentLink } from '../training/training.schemas.js';
import { User } from '../users/user.schema.js';
import { WalletService } from '../wallet/wallet.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import type { PaymentDocument } from '../payments/payment.schema.js';
import { SettingsService } from '../settings/settings.module.js';
import { DomainEvents, type GameActivityEvent } from '../notifications/domain-events.js';
import { AppException } from '../common/errors.js';
import { ConsentService } from '../consent/consent.module.js';
import type { UserDocument } from '../users/user.schema.js';

const holdExpired = () => new AppException('HOLD_EXPIRED', 'مهلت پرداخت این ثبت‌نام تمام شده است. دوباره ثبت‌نام کنید.', 409);
const notPayable = () => new AppException('REGISTRATION_NOT_PAYABLE', 'این ثبت‌نام در انتظار پرداخت نیست.', 409);
const closed = () => new AppException('REGISTRATION_CLOSED', 'ثبت‌نام این مسابقه بسته است.', 409);

/** Registration, payment, refund, automatic categorization, weigh-in and category management. */
@Injectable()
export class RegistrationsService {
  constructor(
    @InjectModel(CompetitionRegistration.name) readonly regs: Model<CompetitionRegistration>,
    @InjectModel(CompetitionCategory.name) readonly categories: Model<CompetitionCategory>,
    @InjectModel(CompetitionBracket.name) private readonly brackets: Model<CompetitionBracket>,
    @InjectModel(CompetitionMatch.name) private readonly matches: Model<CompetitionMatch>,
    @InjectModel(Competition.name) private readonly competitions: Model<Competition>,
    @InjectModel(ParentLink.name) private readonly links: Model<ParentLink>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly comps: CompetitionsService,
    private readonly cards: CardsService,
    private readonly earnings: CompetitionEarningsService,
    private readonly wallet: WalletService,
    private readonly payments: PaymentsService,
    private readonly settings: SettingsService,
    private readonly events: EventEmitter2,
    private readonly consent: ConsentService,
  ) {}

  // ── dto ────────────────────────────────────────────────────────────────

  toDto(r: CompetitionRegistrationDocument): RegistrationDto {
    return {
      id: r.id,
      competitionId: String(r.competitionId),
      competitionTitle: r.competitionTitle,
      eventDate: r.eventDate,
      athleteId: String(r.athleteId),
      athleteName: r.athleteName,
      payerId: String(r.payerId),
      ...(r.clubName ? { clubName: r.clubName } : {}),
      birthDate: r.birthDate,
      gender: r.gender,
      ...(r.skillLevel ? { skillLevel: r.skillLevel } : {}),
      declaredWeight: r.declaredWeight,
      ...(r.weighedWeight !== undefined ? { weighedWeight: r.weighedWeight } : {}),
      status: r.status,
      paymentStatus: r.paymentStatus,
      fee: r.fee,
      ...(r.holdExpiresAt ? { holdExpiresAt: r.holdExpiresAt.toISOString() } : {}),
      eligibility: r.eligibility,
      ...(r.categoryId ? { category: { id: String(r.categoryId), key: r.categoryKey!, label: r.categoryLabel! } } : {}),
      ...(r.bibNumber !== undefined ? { bibNumber: r.bibNumber } : {}),
      ...(r.cardCode ? { cardCode: r.cardCode } : {}),
      ...(r.refundAmount !== undefined ? { refundAmount: r.refundAmount } : {}),
      createdAt: r.createdAt.toISOString(),
      ...(r.paidAt ? { paidAt: r.paidAt.toISOString() } : {}),
    };
  }

  categoryConfig(c: Pick<Competition, 'ageGroups' | 'weightClasses' | 'rules' | 'genders' | 'eventDate'>): CategoryConfig {
    return { ageGroups: c.ageGroups, weightClasses: c.weightClasses, weightModel: c.rules.weightModel, genders: c.genders, splitBySkill: c.rules.splitBySkill, onDate: c.eventDate };
  }

  // ── register ───────────────────────────────────────────────────────────

  /** Resolves who competes: the student themself, or a child linked to the calling parent. */
  private async athleteFor(user: UserDocument, athleteId?: string): Promise<{ id: Types.ObjectId; name: string }> {
    if (!athleteId || athleteId === user.id) {
      if (!hasRole(user, 'student')) throw new AppException('FORBIDDEN', 'فقط شاگرد تأییدشده می‌تواند ثبت‌نام کند. والدین باید فرزند خود را انتخاب کنند.', 403);
      return { id: user._id, name: fullName(user) };
    }
    if (!hasRole(user, 'parent')) throw new AppException('FORBIDDEN', 'به این بخش دسترسی ندارید.', 403);
    const notChild = () => new AppException('CHILD_NOT_FOUND', 'فرزند پیدا نشد.', 404);
    if (!isValidObjectId(athleteId)) throw notChild();
    if (!(await this.links.exists({ parentId: user._id, studentId: new Types.ObjectId(athleteId) }))) throw notChild();
    const child = await this.users.findById(athleteId).select({ firstName: 1, lastName: 1 }).lean();
    if (!child) throw notChild();
    return { id: child._id, name: fullName(child) };
  }

  /** Reserves a seat with one conditional update: the count can never pass the capacity, whatever the parallelism. */
  private claimSeat(competitionId: Types.ObjectId, now: Date) {
    return this.competitions.findOneAndUpdate(
      { _id: competitionId, status: CompetitionStatus.RegistrationOpen, registrationDeadline: { $gt: now }, $expr: { $lt: ['$registeredCount', '$capacity'] } },
      { $inc: { registeredCount: 1 } },
      { returnDocument: 'after' },
    );
  }

  private releaseSeat(competitionId: Types.ObjectId) {
    return this.competitions.updateOne({ _id: competitionId, registeredCount: { $gt: 0 } }, { $inc: { registeredCount: -1 } });
  }

  async register(user: UserDocument, competitionId: string, input: RegisterInput, now = new Date()): Promise<RegisterResultDto> {
    const comp = await this.comps.byId(competitionId);
    if (!oneOf(comp.status, CompetitionStatus.RegistrationOpen, CompetitionStatus.RegistrationClosed, CompetitionStatus.BracketsGenerated, CompetitionStatus.InProgress, CompetitionStatus.Finished)) throw competitionNotFound();
    const athlete = await this.athleteFor(user, input.athleteId);
    if (comp.status !== CompetitionStatus.RegistrationOpen || comp.registrationDeadline <= now) throw closed();

    const res = categorize({ birthDate: input.birthDate, gender: input.gender, weight: input.declaredWeight, skillLevel: input.skillLevel }, this.categoryConfig(comp));
    if (!res.ok) throw new AppException(res.code, res.message, 422);

    // Asked before the registration exists: an unapproved one must never be payable through «ادامهٔ پرداخت».
    const item = { kind: 'competition' as const, key: comp.id as string, title: `شرکت در مسابقهٔ «${comp.title}»`, amount: comp.fee, link: `/competitions/${comp.id}` };
    return this.consent.guard(user, item, () => this.enter(user, athlete, comp, input, now));
  }

  /** Holds a seat for the athlete and takes the payment. */
  private async enter(user: UserDocument, athlete: { id: Types.ObjectId; name: string }, comp: CompetitionDocument, input: RegisterInput, now: Date): Promise<RegisterResultDto> {
    const { holdMinutes } = (await this.settings.get()).spaces;
    const id = new Types.ObjectId();
    let reg: CompetitionRegistrationDocument;
    try {
      reg = await this.regs.create({
        _id: id,
        competitionId: comp._id,
        ownerId: comp.ownerId,
        competitionTitle: comp.title,
        eventDate: comp.eventDate,
        athleteId: athlete.id,
        payerId: user._id,
        athleteName: athlete.name,
        ...(input.clubName ? { clubName: input.clubName } : {}),
        birthDate: input.birthDate,
        gender: input.gender,
        ...(input.skillLevel ? { skillLevel: input.skillLevel } : {}),
        declaredWeight: input.declaredWeight,
        status: 'pending_payment',
        paymentStatus: 'unpaid',
        active: true,
        fee: comp.fee,
        payWith: input.payWith,
        holdExpiresAt: new Date(now.getTime() + holdMinutes * 60_000),
      });
    } catch (e) {
      if (isDup(e)) throw new AppException('ALREADY_REGISTERED', 'این ورزشکار قبلاً در این مسابقه ثبت‌نام کرده است.', 409);
      throw e;
    }

    let seat = await this.claimSeat(comp._id, now);
    if (!seat && (await this.releaseExpired(now, { competitionId: comp._id }))) seat = await this.claimSeat(comp._id, now);
    if (!seat) {
      await this.regs.deleteOne({ _id: id, paymentStatus: 'unpaid' });
      const fresh = await this.competitions.findById(comp._id).lean();
      throw fresh && fresh.status === CompetitionStatus.RegistrationOpen && fresh.registrationDeadline > now
        ? new AppException('COMPETITION_FULL', 'ظرفیت این مسابقه تکمیل شده است.', 409)
        : closed();
    }

    try {
      return await this.settle(user, reg, comp, input.payWith, now);
    } catch (e) {
      // Placing + paying is one step for the payer: a failed first payment leaves no registration behind.
      await this.dropUnpaid(reg);
      throw e;
    }
  }

  /** Takes the payment of a held registration: free = settled at once, wallet = debit, gateway = redirect. */
  private async settle(user: UserDocument, reg: CompetitionRegistrationDocument, comp: CompetitionDocument, payWith: 'wallet' | 'gateway', now: Date): Promise<RegisterResultDto> {
    if (reg.fee > 0 && payWith === 'gateway') {
      const { redirectUrl } = await this.payments.start(user, {
        purpose: 'competition_registration',
        amount: reg.fee,
        refId: reg.id,
        description: `ثبت‌نام در مسابقه «${comp.title}» — ${reg.athleteName}`,
      });
      return { registration: this.toDto(reg), redirectUrl };
    }
    const paid = await this.payFromWallet(user, reg, comp, now);
    return { registration: this.toDto(paid) };
  }

  /** Removes a never-paid registration and frees its seat (exactly once: only the winner of the delete releases). */
  private async dropUnpaid(reg: { _id: Types.ObjectId; competitionId: Types.ObjectId }) {
    const gone = await this.regs.findOneAndDelete({ _id: reg._id, status: 'pending_payment', paymentStatus: 'unpaid' });
    if (gone) await this.releaseSeat(reg.competitionId);
  }

  private async payFromWallet(user: UserDocument, reg: CompetitionRegistrationDocument, comp: CompetitionDocument, now: Date): Promise<CompetitionRegistrationDocument> {
    if (reg.fee > 0) {
      await this.wallet.debit(user._id, reg.fee, {
        kind: WalletEntryKind.CompetitionFee,
        description: `ثبت‌نام در مسابقه «${comp.title}» — ${reg.athleteName}`,
        idempotencyKey: `competition-reg:${reg.id}:pay`,
        ref: { type: 'competition_registration', id: reg.id },
      });
    }
    const paid = await this.markPaid(reg, { payWith: 'wallet' }, now);
    if (paid) return paid;
    const current = (await this.regs.findById(reg._id))!;
    if (current.paidAt && current.paymentStatus === 'paid' && !current.paymentId) return current; // a parallel request won
    if (reg.fee > 0) {
      await this.wallet.credit(user._id, reg.fee, {
        kind: WalletEntryKind.CompetitionRefund,
        description: `بازگشت وجه ثبت‌نام مسابقه «${comp.title}»`,
        idempotencyKey: `competition-reg:${reg.id}:revert`,
        ref: { type: 'competition_registration', id: reg.id },
      });
    }
    throw current.paymentStatus === 'paid' ? notPayable() : holdExpired();
  }

  /** pending_payment/unpaid -> registered/paid. One winner under concurrency; then ledger row, category and card. */
  private async markPaid(reg: CompetitionRegistrationDocument, extra: { payWith: 'wallet' | 'gateway'; paymentId?: Types.ObjectId }, now: Date): Promise<CompetitionRegistrationDocument | null> {
    const q = await this.earnings.quote(reg.ownerId, reg.fee);
    const filter: QueryFilter<CompetitionRegistration> = { _id: reg._id, status: 'pending_payment', paymentStatus: 'unpaid' };
    // A wallet payer is on the page and may not use an expired hold; a gateway payment already took the money.
    if (extra.payWith === 'wallet') filter.holdExpiresAt = { $gt: now };
    const paid = await this.regs.findOneAndUpdate(
      filter,
      {
        $set: { status: 'registered', paymentStatus: 'paid', paidAt: now, payWith: extra.payWith, commissionPercent: q.commissionPercent, commissionAmount: q.commissionAmount, ownerEarning: q.ownerEarning, toCoaches: q.toCoaches, ...(extra.paymentId ? { paymentId: extra.paymentId } : {}) },
        $unset: { holdExpiresAt: '' },
      },
      { returnDocument: 'after' },
    );
    if (!paid) return null;
    return this.afterPaid(paid);
  }

  /** Everything that follows a payment; idempotent so the job can repair a crash in the middle. */
  async afterPaid(paid: CompetitionRegistrationDocument): Promise<CompetitionRegistrationDocument> {
    const comp = await this.competitions.findById(paid.competitionId);
    if (!comp) return paid;
    await this.earnings.record(paid, comp);
    let current = paid;
    if (comp.rules.autoCategorize && !paid.categoryId) current = (await this.recategorize(paid, comp)).reg;
    this.played(paid, false);
    const card = await this.cards.issue(current, comp);
    const done = await this.regs.findOneAndUpdate({ _id: paid._id }, { $set: { cardCode: card.code, bibNumber: card.bibNumber } }, { returnDocument: 'after' });
    this.comps.notify([paid.payerId], 'Registered', `ثبت‌نام «${paid.athleteName}» در «${comp.title}» انجام شد.${card.bibNumber ? ` شمارهٔ شرکت‌کننده: ${card.bibNumber}` : ''}`, '/competitions/registrations', { competitionId: comp.id, registrationId: paid.id });
    this.comps.notify([comp.ownerId], 'Registered', `ثبت‌نام جدید در «${comp.title}»: ${paid.athleteName}`, '/club/competitions', { competitionId: comp.id });
    return done ?? current;
  }

  private played(r: CompetitionRegistrationDocument, undo: boolean) {
    this.events.emit(DomainEvents.GameActivity, { userId: String(r.athleteId), kind: 'competition', ref: r.id as string, undo } satisfies GameActivityEvent);
  }

  /** Resumes payment of a held registration. */
  async pay(user: UserDocument, id: string, payWith: 'wallet' | 'gateway', now = new Date()): Promise<RegisterResultDto> {
    const reg = isValidObjectId(id) ? await this.regs.findOne({ _id: id, payerId: user._id }) : null;
    if (!reg) throw registrationNotFound();
    if (reg.status !== 'pending_payment' || reg.paymentStatus !== 'unpaid') throw notPayable();
    if (!reg.holdExpiresAt || reg.holdExpiresAt <= now) {
      await this.releaseExpired(now, { _id: reg._id });
      throw holdExpired();
    }
    const comp = await this.comps.byId(String(reg.competitionId));
    return this.settle(user, reg, comp, payWith, now);
  }

  /** Payment handler for purpose `competition_registration` (idempotent). */
  async onPaymentPaid(payment: PaymentDocument) {
    const reg = payment.refId && isValidObjectId(payment.refId) ? await this.regs.findById(payment.refId) : null;
    if (!reg) return;
    const paid = await this.markPaid(reg, { payWith: 'gateway', paymentId: payment._id }, new Date());
    if (paid) return;
    const current = await this.regs.findById(reg._id);
    if (current?.paymentId?.equals(payment._id)) return;
    // The hold was released or the registration was paid another way: the money must not be lost.
    await this.wallet.credit(payment.userId, payment.amount, {
      kind: WalletEntryKind.CompetitionRefund,
      description: `بازگشت وجه پرداخت ثبت‌نام مسابقه «${reg.competitionTitle}»`,
      idempotencyKey: `payment-refund:${payment.id}`,
      ref: { type: 'competition_registration', id: reg.id },
    });
  }

  // ── holds ──────────────────────────────────────────────────────────────

  /** Unpaid holds past their deadline become `expired` and free their seat. Each is exactly-once (conditional update). */
  async releaseExpired(now: Date, extra: QueryFilter<CompetitionRegistration> = {}): Promise<number> {
    const due = await this.regs.find({ status: 'pending_payment', paymentStatus: 'unpaid', holdExpiresAt: { $lte: now }, ...extra }).select({ _id: 1 }).limit(500).lean();
    let n = 0;
    for (const d of due) {
      const moved = await this.regs.findOneAndUpdate(
        { _id: d._id, status: 'pending_payment', paymentStatus: 'unpaid', holdExpiresAt: { $lte: now } },
        { $set: { status: 'expired', cancelledAt: now }, $unset: { active: '', holdExpiresAt: '' } },
        { returnDocument: 'after' },
      );
      if (!moved) continue;
      await this.releaseSeat(moved.competitionId);
      n++;
    }
    return n;
  }

  // ── cancel / refund ────────────────────────────────────────────────────

  /**
   * registered/paid -> cancelled, frees the seat, refunds the payer's wallet in full, voids the ledger row and revokes
   * the card. Returns null when it did not match (someone else cancelled first).
   */
  async cancelPaid(filter: QueryFilter<CompetitionRegistration>, now: Date, note: string): Promise<CompetitionRegistrationDocument | null> {
    const moved = await this.regs.findOneAndUpdate(
      { ...filter, status: 'registered', paymentStatus: 'paid' },
      { $set: { status: 'cancelled', cancelledAt: now }, $unset: { active: '' } },
      { returnDocument: 'after' },
    );
    if (!moved) return null;
    await this.releaseSeat(moved.competitionId);
    const done = await this.finishRefund(moved, note);
    if (moved.categoryId) await this.markStale([moved.categoryId]);
    return done;
  }

  /** Refund + ledger + card for an already-cancelled paid registration. Idempotent (wallet key); the job repairs a crash. */
  async finishRefund(reg: CompetitionRegistrationDocument, note: string): Promise<CompetitionRegistrationDocument> {
    if (reg.fee > 0) {
      await this.wallet.credit(reg.payerId, reg.fee, {
        kind: WalletEntryKind.CompetitionRefund,
        description: `بازگشت وجه ثبت‌نام مسابقه «${reg.competitionTitle}»`,
        idempotencyKey: `competition-reg:${reg.id}:refund`,
        ref: { type: 'competition_registration', id: reg.id },
      });
    }
    await this.earnings.voidFor(reg._id);
    await this.cards.revoke(reg._id);
    this.played(reg, true);
    const done = await this.regs.findOneAndUpdate({ _id: reg._id }, { $set: { paymentStatus: 'refunded', refundAmount: reg.fee } }, { returnDocument: 'after' });
    this.comps.notify([reg.payerId], 'Registered', `ثبت‌نام «${reg.athleteName}» در «${reg.competitionTitle}» لغو شد.${reg.fee ? ' مبلغ پرداختی به کیف پول برگشت.' : ''} ${note}`.trim(), '/competitions/registrations', { registrationId: reg.id });
    return done ?? reg;
  }

  /** Cancelled registrations whose refund step did not finish (a crash between the two writes). */
  async repairRefunds(): Promise<number> {
    const stuck = await this.regs.find({ status: 'cancelled', paymentStatus: 'paid' }).limit(200).exec();
    for (const r of stuck) await this.finishRefund(r, '');
    return stuck.length;
  }

  /** Athlete/parent cancellation: full refund while registration is open and the deadline has not passed. */
  async cancelMine(user: UserDocument, id: string, now = new Date()): Promise<RegistrationDto> {
    const reg = isValidObjectId(id) ? await this.regs.findOne({ _id: id, $or: [{ payerId: user._id }, { athleteId: user._id }] }) : null;
    if (!reg) throw registrationNotFound();
    const comp = await this.comps.byId(String(reg.competitionId));
    const notCancellable = () => new AppException('REGISTRATION_NOT_CANCELLABLE', 'لغو این ثبت‌نام دیگر ممکن نیست (مهلت ثبت‌نام گذشته یا جدول تولید شده است).', 409);
    if (reg.status === 'pending_payment') {
      // An unpaid hold can always be dropped.
      const moved = await this.regs.findOneAndUpdate({ _id: reg._id, status: 'pending_payment', paymentStatus: 'unpaid' }, { $set: { status: 'cancelled', cancelledAt: now }, $unset: { active: '', holdExpiresAt: '' } }, { returnDocument: 'after' });
      if (!moved) throw notCancellable();
      await this.releaseSeat(moved.competitionId);
      return this.toDto(moved);
    }
    if (reg.status !== 'registered' || comp.status !== CompetitionStatus.RegistrationOpen || comp.registrationDeadline <= now) throw notCancellable();
    const done = await this.cancelPaid({ _id: reg._id }, now, '');
    if (!done) throw notCancellable();
    return this.toDto(done);
  }

  /** Organizer cancellation with a full refund (before the competition starts). */
  async cancelByOrganizer(user: UserDocument, competitionId: string, id: string, now = new Date()): Promise<RegistrationDto> {
    const comp = await this.comps.owned(user, competitionId);
    const reg = isValidObjectId(id) ? await this.regs.findOne({ _id: id, competitionId: comp._id }) : null;
    if (!reg) throw registrationNotFound();
    if (!oneOf(comp.status, CompetitionStatus.RegistrationOpen, CompetitionStatus.RegistrationClosed, CompetitionStatus.BracketsGenerated)) throw invalidState('پس از شروع مسابقه لغو ثبت‌نام ممکن نیست.', 'COMPETITION_LOCKED');
    const done = await this.cancelPaid({ _id: reg._id }, now, 'توسط برگزارکننده لغو شد.');
    if (!done) throw invalidState('این ثبت‌نام قابل لغو نیست.', 'REGISTRATION_NOT_CANCELLABLE');
    await this.comps.record(actorOf(user), 'registration.cancel', comp.id, { registration: { before: reg.id, after: 'cancelled' } });
    return this.toDto(done);
  }

  /** Cancels a competition: every hold is released and every paid registration refunded. */
  async cancelCompetition(user: UserDocument, id: string, reason: string, now = new Date()) {
    const comp = await this.comps.owned(user, id);
    const moved = await this.competitions.findOneAndUpdate(
      { _id: comp._id, status: { $nin: [CompetitionStatus.Finished, CompetitionStatus.Cancelled] } },
      { $set: { status: CompetitionStatus.Cancelled, cancelReason: reason } },
      { returnDocument: 'after' },
    );
    if (!moved) throw invalidState('این مسابقه قابل لغو نیست.', 'INVALID_STATE');
    await this.comps.record(actorOf(user), 'competition.cancel', comp.id, { status: { before: comp.status, after: 'cancelled' }, reason: { before: null, after: reason } });
    await this.sweepCancelled(comp._id, now, reason);
    return this.comps.toDto((await this.competitions.findById(comp._id))!, { owner: true });
  }

  /** Finishes the sweep of every cancelled competition that still has open holds or unrefunded registrations. */
  async sweepAllCancelled(now: Date): Promise<number> {
    const open = await this.regs.distinct('competitionId', { $or: [{ status: 'pending_payment' }, { status: 'registered', paymentStatus: 'paid' }] });
    const cancelled = await this.competitions.find({ _id: { $in: open }, status: CompetitionStatus.Cancelled }).select({ _id: 1 }).lean();
    let n = 0;
    for (const c of cancelled) n += await this.sweepCancelled(c._id, now);
    return n;
  }

  /** Releases holds and refunds paid registrations of a cancelled competition (also run by the job after a crash). */
  async sweepCancelled(competitionId: Types.ObjectId, now: Date, reason = ''): Promise<number> {
    let n = 0;
    const holds = await this.regs.find({ competitionId, status: 'pending_payment' }).select({ _id: 1 }).lean();
    for (const h of holds) {
      const moved = await this.regs.findOneAndUpdate({ _id: h._id, status: 'pending_payment' }, { $set: { status: 'cancelled', cancelledAt: now }, $unset: { active: '', holdExpiresAt: '' } }, { returnDocument: 'after' });
      if (moved) {
        await this.releaseSeat(competitionId);
        n++;
      }
    }
    const paid = await this.regs.find({ competitionId, status: 'registered', paymentStatus: 'paid' }).select({ _id: 1 }).lean();
    for (const p of paid) {
      if (await this.cancelPaid({ _id: p._id }, now, `مسابقه لغو شد.${reason ? ` دلیل: ${reason}` : ''}`)) n++;
    }
    return n;
  }

  // ── reads ──────────────────────────────────────────────────────────────

  async listMine(user: UserDocument): Promise<RegistrationDto[]> {
    const rows = await this.regs.find({ $or: [{ payerId: user._id }, { athleteId: user._id }] }).sort({ createdAt: -1 }).limit(200).exec();
    return rows.map((r) => this.toDto(r));
  }

  async listFor(user: UserDocument, competitionId: string, q: { status?: string; page: number; pageSize: number }): Promise<Page<RegistrationDto>> {
    const comp = await this.comps.owned(user, competitionId);
    const filter: QueryFilter<CompetitionRegistration> = { competitionId: comp._id };
    if (q.status) filter.status = q.status as never;
    const [rows, total] = await Promise.all([
      this.regs.find(filter).sort({ createdAt: 1, _id: 1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).exec(),
      this.regs.countDocuments(filter),
    ]);
    return { items: rows.map((r) => this.toDto(r)), total, page: q.page, pageSize: q.pageSize };
  }

  // ── categorization ─────────────────────────────────────────────────────

  async ensureCategory(competitionId: Types.ObjectId, c: { key: string; label: string; ageGroup: string; gender: 'male' | 'female'; weightClass: string | null; skillLevel: string | null }): Promise<CompetitionCategoryDocument> {
    let doc = await this.categories.findOne({ competitionId, key: c.key });
    if (!doc) {
      try {
        doc = await this.categories.create({ competitionId, key: c.key, label: c.label, ageGroup: c.ageGroup, gender: c.gender, weightClass: c.weightClass, skillLevel: c.skillLevel as never });
      } catch (e) {
        if (!isDup(e)) throw e;
        doc = await this.categories.findOne({ competitionId, key: c.key });
      }
    }
    // A merged-away group sends newcomers to the group it was merged into.
    for (let i = 0; doc?.mergedIntoId && i < 10; i++) doc = await this.categories.findById(doc.mergedIntoId);
    return doc!;
  }

  /** Runs the engine on the registration (verified weight if weighed in, else declared) and stores the outcome. */
  async recategorize(reg: CompetitionRegistrationDocument, comp: CompetitionDocument): Promise<{ reg: CompetitionRegistrationDocument; ok: boolean; changed: boolean }> {
    const res = categorize(
      { birthDate: reg.birthDate, gender: reg.gender, weight: reg.weighedWeight ?? reg.declaredWeight, skillLevel: reg.skillLevel },
      this.categoryConfig(comp),
    );
    const before = reg.categoryId ? String(reg.categoryId) : null;
    if (!res.ok) {
      const next = await this.regs.findOneAndUpdate(
        { _id: reg._id },
        { $set: { eligibility: 'ineligible' }, $unset: { categoryId: '', categoryKey: '', categoryLabel: '' } },
        { returnDocument: 'after' },
      );
      if (reg.categoryId) await this.markStale([reg.categoryId]);
      await this.cards.syncLabel(reg._id, undefined);
      return { reg: next ?? reg, ok: false, changed: before !== null };
    }
    const cat = await this.ensureCategory(comp._id, res.category);
    const next = await this.regs.findOneAndUpdate(
      { _id: reg._id },
      { $set: { eligibility: 'eligible', categoryId: cat._id, categoryKey: cat.key, categoryLabel: cat.label } },
      { returnDocument: 'after' },
    );
    const changed = before !== String(cat._id);
    if (changed) {
      await this.markStale([cat._id, ...(reg.categoryId ? [reg.categoryId] : [])]);
      await this.cards.syncLabel(reg._id, cat.label);
    }
    return { reg: next ?? reg, ok: true, changed };
  }

  /** A group changed after its bracket was generated: the bracket must be regenerated before the start. */
  async markStale(categoryIds: Types.ObjectId[]) {
    await this.brackets.updateMany({ categoryId: { $in: categoryIds }, status: 'active' }, { $set: { stale: true } });
  }

  private async paidRegistration(comp: CompetitionDocument, id: string) {
    const reg = isValidObjectId(id) ? await this.regs.findOne({ _id: id, competitionId: comp._id, status: 'registered' }) : null;
    if (!reg) throw registrationNotFound();
    return reg;
  }

  /** After the start only a super admin may change athlete data (authorized change, audited). */
  private assertEditable(comp: CompetitionDocument, a: Actor) {
    if (oneOf(comp.status, CompetitionStatus.Finished, CompetitionStatus.Cancelled, CompetitionStatus.Draft, CompetitionStatus.PendingApproval, CompetitionStatus.Rejected)) throw invalidState('در وضعیت فعلی مسابقه این کار ممکن نیست.', 'INVALID_STATE');
    if (comp.status === CompetitionStatus.InProgress && !a.admin) throw new AppException('ADMIN_APPROVAL_REQUIRED', 'پس از شروع مسابقه هر تغییر نیازمند تأیید مدیر کل است.', 403);
  }

  async weighIn(user: UserDocument, competitionId: string, id: string, actualWeight: number, now = new Date()): Promise<RegistrationDto> {
    const comp = await this.comps.owned(user, competitionId);
    const a = actorOf(user);
    this.assertEditable(comp, a);
    const reg = await this.paidRegistration(comp, id);
    const before = { weight: reg.weighedWeight ?? null, category: reg.categoryLabel ?? null };
    const set = await this.regs.findOneAndUpdate({ _id: reg._id, status: 'registered' }, { $set: { weighedWeight: actualWeight, weighedAt: now, weighedBy: user._id } }, { returnDocument: 'after' });
    const { reg: next, ok } = await this.recategorize(set!, comp);
    await this.comps.record(a, 'registration.weigh_in', comp.id, {
      weight: { before: before.weight, after: actualWeight },
      category: { before: before.category, after: next.categoryLabel ?? null },
      registration: { before: reg.id, after: reg.id },
    });
    this.comps.notify(
      [reg.payerId],
      'Registered',
      ok ? `وزن‌کشی «${reg.athleteName}» ثبت شد: ${actualWeight} کیلوگرم — ${next.categoryLabel}.` : `وزن‌کشی «${reg.athleteName}» ثبت شد اما وزن (${actualWeight}) با هیچ دسته‌ای مطابقت ندارد. با برگزارکننده تماس بگیرید.`,
      '/competitions/registrations',
      { registrationId: reg.id },
    );
    return this.toDto(next);
  }

  async correctAthlete(user: UserDocument, competitionId: string, id: string, patch: { birthDate?: string; gender?: 'male' | 'female'; clubName?: string; skillLevel?: SkillLevel; reason: string }): Promise<RegistrationDto> {
    const comp = await this.comps.owned(user, competitionId);
    const a = actorOf(user);
    this.assertEditable(comp, a);
    const reg = await this.paidRegistration(comp, id);
    const { reason, ...fields } = patch;
    const set = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
    if (!Object.keys(set).length) return this.toDto(reg);
    const updated = await this.regs.findOneAndUpdate({ _id: reg._id, status: 'registered' }, { $set: set }, { returnDocument: 'after' });
    const { reg: next } = await this.recategorize(updated!, comp);
    const changes: Record<string, { before: unknown; after: unknown }> = { reason: { before: null, after: reason }, registration: { before: reg.id, after: reg.id } };
    for (const k of Object.keys(set)) changes[k] = { before: (reg.toObject() as unknown as Record<string, unknown>)[k] ?? null, after: set[k] };
    await this.comps.record(a, 'registration.correct', comp.id, changes);
    return this.toDto(next);
  }

  /** Runs the engine for every paid registration without a category (organizer action when automatic categorization is off). */
  async categorizeAll(user: UserDocument, competitionId: string): Promise<{ assigned: number }> {
    const comp = await this.comps.owned(user, competitionId);
    this.assertEditable(comp, actorOf(user));
    const rows = await this.regs.find({ competitionId: comp._id, status: 'registered', categoryId: { $exists: false } }).exec();
    let assigned = 0;
    for (const r of rows) {
      const { ok } = await this.recategorize(r, comp);
      if (ok) assigned++;
    }
    await this.comps.record(actorOf(user), 'competition.categorize', comp.id, { assigned: { before: null, after: assigned } });
    return { assigned };
  }

  async listCategories(user: UserDocument, competitionId: string): Promise<CategoryDto[]> {
    const comp = await this.comps.owned(user, competitionId);
    return this.categoryDtos(comp._id);
  }

  async categoryDtos(competitionId: Types.ObjectId): Promise<CategoryDto[]> {
    const [cats, counts, brackets] = await Promise.all([
      this.categories.find({ competitionId }).sort({ label: 1 }).exec(),
      this.regs.aggregate<{ _id: Types.ObjectId; n: number }>([{ $match: { competitionId, status: 'registered', eligibility: 'eligible', categoryId: { $exists: true } } }, { $group: { _id: '$categoryId', n: { $sum: 1 } } }]),
      this.brackets.find({ competitionId, status: 'active' }).lean(),
    ]);
    const n = new Map(counts.map((c) => [String(c._id), c.n]));
    return cats.map((c) => {
      const b = brackets.find((x) => x.categoryId.equals(c._id));
      return {
        id: c.id,
        key: c.key,
        label: c.label,
        ageGroup: c.ageGroup,
        gender: c.gender,
        weightClass: c.weightClass,
        skillLevel: c.skillLevel,
        athleteCount: n.get(c.id) ?? 0,
        ...(c.mergedIntoId ? { mergedIntoId: String(c.mergedIntoId) } : {}),
        ...(b ? { bracket: { id: String(b._id), format: b.format, generationVersion: b.generationVersion, stale: b.stale } } : {}),
      };
    });
  }

  /** Moves the athletes of a small group into another one (the design's «نیاز به ادغام»). */
  async mergeCategory(user: UserDocument, competitionId: string, id: string, intoId: string): Promise<CategoryDto[]> {
    const comp = await this.comps.owned(user, competitionId);
    this.assertEditable(comp, actorOf(user));
    if (comp.status === CompetitionStatus.InProgress) throw invalidState('پس از شروع مسابقه ادغام ممکن نیست.', 'BRACKETS_LOCKED');
    const bad = () => new AppException('CATEGORY_NOT_FOUND', 'دستهٔ مورد نظر یافت نشد.', 404);
    if (!isValidObjectId(id) || !isValidObjectId(intoId) || id === intoId) throw bad();
    const [src, dst] = await Promise.all([this.categories.findOne({ _id: id, competitionId: comp._id }), this.categories.findOne({ _id: intoId, competitionId: comp._id })]);
    if (!src || !dst || src.mergedIntoId || dst.mergedIntoId) throw bad();
    for (const cat of [src, dst]) {
      const ids = (await this.brackets.find({ categoryId: cat._id, status: 'active' }).select({ _id: 1 }).lean()).map((b) => b._id);
      if (ids.length && (await this.matches.countDocuments({ bracketId: { $in: ids }, status: { $in: ['submitted', 'confirmed'] } }))) {
        throw invalidState('در یکی از این دسته‌ها نتیجهٔ مسابقه ثبت شده و ادغام ممکن نیست.', 'BRACKETS_LOCKED');
      }
    }
    const moved = await this.categories.updateOne({ _id: src._id, mergedIntoId: { $exists: false } }, { $set: { mergedIntoId: dst._id } });
    if (!moved.modifiedCount) throw bad();
    const regs = await this.regs.find({ competitionId: comp._id, categoryId: src._id }).select({ _id: 1 }).lean();
    await this.regs.updateMany({ competitionId: comp._id, categoryId: src._id }, { $set: { categoryId: dst._id, categoryKey: dst.key, categoryLabel: dst.label } });
    for (const r of regs) await this.cards.syncLabel(r._id, dst.label);
    await this.markStale([src._id, dst._id]);
    await this.comps.record(actorOf(user), 'competition.merge_category', comp.id, { category: { before: src.label, after: dst.label } });
    return this.categoryDtos(comp._id);
  }

  /** Paid registrations that never got their category/card (a crash after payment): finish them. */
  async repairPaid(limit = 200): Promise<number> {
    const rows = await this.regs.find({ status: 'registered', paymentStatus: 'paid', cardCode: { $exists: false } }).limit(limit).exec();
    for (const r of rows) await this.afterPaid(r);
    return rows.length;
  }
}
