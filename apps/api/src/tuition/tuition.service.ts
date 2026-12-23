import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { TuitionPayment, TuitionPaymentDocument, periodName, periodOf, toTuitionDto } from './tuition.schema.js';
import { ParentLink, TrainingClass } from '../training/training.schemas.js';
import { RosterService } from '../training/roster.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import type { PaymentDocument } from '../payments/payment.schema.js';
import type { UserDocument } from '../users/user.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { toPersianDigits } from '@seko/shared';
import { RevenueService } from '../revenue/revenue.module.js';
import { AppException } from '../common/errors.js';
import { ConsentService } from '../consent/consent.module.js';
import { SettingsService } from '../settings/settings.module.js';
import { addDays, jalaliMonthStart, tehranDate } from '../training/tehran.js';

export type PayWith = 'wallet' | 'gateway';

const childNotFound = () => new AppException('CHILD_NOT_FOUND', 'فرزند یافت نشد.', 404);
const classNotFound = () => new AppException('CLASS_NOT_FOUND', 'کلاس یافت نشد.', 404);
const isDup = (e: unknown) => (e as { code?: number })?.code === 11000;
const hasRole = (u: UserDocument, role: string) => u.roles.some((r) => r.role === role && r.status === 'approved');

/** Monthly class fees paid by a student or a linked parent into the coach's wallet (wallet or gateway). */
@Injectable()
export class TuitionService {
  constructor(
    @InjectModel(TuitionPayment.name) private readonly tuition: Model<TuitionPayment>,
    @InjectModel(TrainingClass.name) private readonly classes: Model<TrainingClass>,
    @InjectModel(ParentLink.name) private readonly links: Model<ParentLink>,
    private readonly wallet: WalletService,
    private readonly payments: PaymentsService,
    private readonly roster: RosterService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    private readonly revenue: RevenueService,
    private readonly consent: ConsentService,
  ) {}

  private async notifyCoach(doc: TuitionPaymentDocument, amount: number) {
    const student = await this.roster.person(doc.studentId, 'student');
    const toman = toPersianDigits(amount.toLocaleString('en-US')).replace(/,/g, '٬');
    this.notifications.notifyQuietly([doc.coachId], {
      type: 'tuition_received',
      title: 'شهریه دریافت شد',
      body: `${student.name} — شهریهٔ ${periodName(doc.period)}: ${toman} تومان`,
      link: '/coach/finance',
      data: { tuitionId: doc.id, studentId: String(doc.studentId), period: doc.period },
    });
  }

  /** The student the caller may pay for: themself (student) or a linked child (parent). */
  async resolveStudent(user: UserDocument, studentId?: string): Promise<Types.ObjectId> {
    if (!studentId || studentId === user.id) {
      if (!hasRole(user, 'student')) throw childNotFound();
      return user._id;
    }
    if (!hasRole(user, 'parent') || !isValidObjectId(studentId)) throw childNotFound();
    const link = await this.links.exists({ parentId: user._id, studentId: new Types.ObjectId(studentId) });
    if (!link) throw childNotFound();
    return new Types.ObjectId(studentId);
  }

  /** Periods a payer may choose: previous, current or next Jalali month. */
  allowedPeriods(today = tehranDate()) {
    return [periodOf(today, 1), periodOf(today), periodOf(addDays(jalaliMonthStart(today), 32))];
  }

  async pay(user: UserDocument, input: { classId: string; studentId?: string; period?: string; payWith: PayWith }) {
    const studentId = await this.resolveStudent(user, input.studentId);
    const cls = isValidObjectId(input.classId)
      ? await this.classes.findOne({ _id: input.classId, active: true, studentIds: studentId }).lean()
      : null;
    if (!cls) throw classNotFound();
    const period = input.period ?? periodOf(tehranDate());
    if (!this.allowedPeriods().includes(period)) {
      throw new AppException('INVALID_PERIOD', 'فقط شهریهٔ ماه قبل، ماه جاری یا ماه بعد قابل پرداخت است.', 400);
    }
    const doc = await this.dueFor(cls._id, cls.coachId, studentId, period, cls.feeToman);
    if (doc.status === 'paid') {
      if (doc.method === 'wallet') await this.transfer(doc, doc.payerId ?? user._id, cls.title); // finish a half-done transfer
      return { created: false, body: { alreadyPaid: true, tuition: toTuitionDto(doc) } };
    }
    const description = `شهریهٔ ${cls.title} — ${periodName(period)}`;
    return this.consent.guard(user, { kind: 'tuition', key: doc.id as string, title: description, amount: doc.amount, link: '/student/payments' }, () =>
      this.charge(user, doc, cls.title, description, input.payWith),
    );
  }

  private async charge(user: UserDocument, doc: TuitionPaymentDocument, classTitle: string, description: string, payWith: PayWith) {
    if (payWith === 'gateway') {
      const { paymentId, redirectUrl } = await this.payments.start(user, { purpose: 'tuition', amount: doc.amount, refId: doc.id, description });
      return { created: true, body: { tuition: toTuitionDto(doc), paymentId, redirectUrl } };
    }
    // Wallet: claim the fee first so a parallel request (or a gateway callback) cannot pay it a second time.
    const claimed = await this.tuition.findOneAndUpdate(
      { _id: doc._id, status: 'pending' },
      { $set: { status: 'paid', method: 'wallet', payerId: user._id, paidAt: new Date(), coachAmount: await this.coachShare(doc.amount) } },
      { returnDocument: 'after' },
    );
    if (!claimed) {
      const current = (await this.tuition.findById(doc._id))!;
      return { created: false, body: { alreadyPaid: true, tuition: toTuitionDto(current) } };
    }
    try {
      await this.debitPayer(claimed, user._id, classTitle);
    } catch (e) {
      await this.tuition.updateOne(
        { _id: doc._id, status: 'paid', method: 'wallet', payerId: user._id },
        { $set: { status: 'pending' }, $unset: { method: 1, payerId: 1, paidAt: 1, coachAmount: 1 } },
      );
      throw e;
    }
    // The payer has paid: from here nothing may reopen the fee.
    await this.transfer(claimed, user._id, classTitle);
    await this.notifyCoach(claimed, claimed.coachAmount!).catch(() => undefined);
    return { created: true, body: { tuition: toTuitionDto(claimed), balance: await this.wallet.balance(user._id) } };
  }

  private async coachShare(amount: number) {
    return (await this.revenue.split('tuition', amount)).coach;
  }

  private debitPayer(doc: TuitionPaymentDocument, payerId: Types.ObjectId, classTitle: string) {
    return this.wallet.debit(payerId, doc.amount, {
      kind: 'tuition_payment',
      description: `پرداخت شهریهٔ ${classTitle} — ${periodName(doc.period)}`,
      idempotencyKey: `tuition:${doc.id}:debit`,
      ref: { type: 'tuition', id: doc.id },
    });
  }

  private async transfer(doc: TuitionPaymentDocument, payerId: Types.ObjectId, classTitle: string) {
    const [payer, student] = await Promise.all([this.roster.person(payerId, 'parent'), this.roster.person(doc.studentId, 'student')]);
    const label = `${classTitle} — ${periodName(doc.period)}`;
    const ref = { type: 'tuition', id: doc.id };
    await this.debitPayer(doc, payerId, classTitle);
    const share = doc.coachAmount ?? doc.amount;
    if (share > 0) {
      await this.wallet.credit(doc.coachId, share, { kind: 'tuition_income', description: `دریافت شهریهٔ ${student.name || payer.name} — ${label}`, idempotencyKey: `tuition:${doc.id}:credit`, ref });
    }
    await this.revenue.record({ service: 'tuition', ref, gross: doc.amount, coach: share });
  }

  /** The (class, student, period) fee record, created on first use; a pending one follows the current class fee. */
  private async dueFor(classId: Types.ObjectId, coachId: Types.ObjectId, studentId: Types.ObjectId, period: string, fee: number) {
    const key = { classId, studentId, period };
    for (let i = 0; i < 3; i++) {
      try {
        const doc = await this.tuition.findOneAndUpdate(
          key,
          { $setOnInsert: { ...key, coachId, status: 'pending', amount: fee } },
          { upsert: true, returnDocument: 'after' },
        );
        if (doc.status === 'pending' && doc.amount !== fee) {
          return (await this.tuition.findOneAndUpdate({ _id: doc._id, status: 'pending' }, { $set: { amount: fee } }, { returnDocument: 'after' })) ?? doc;
        }
        return doc;
      } catch (e) {
        if (!isDup(e)) throw e; // two upserts raced: the other one inserted, read it on the next pass
      }
    }
    return (await this.tuition.findOne(key))!;
  }

  /** Payment handler for purpose `tuition` (idempotent): marks the fee paid and credits the coach. */
  async onPaymentPaid(p: PaymentDocument) {
    const doc = p.refId && isValidObjectId(p.refId) ? await this.tuition.findById(p.refId) : null;
    if (!doc) return;
    const mine =
      doc.paymentId === p.id
        ? doc
        : await this.tuition.findOneAndUpdate(
            { _id: doc._id, status: 'pending' },
            // The amount actually paid wins: the class fee may have changed while this payment was pending.
            { $set: { status: 'paid', method: 'gateway', paymentId: p.id, payerId: p.userId, paidAt: new Date(), amount: p.amount, coachAmount: await this.coachShare(p.amount) } },
            { returnDocument: 'after' },
          );
    if (mine) {
      const share = mine.coachAmount ?? p.amount;
      if (share > 0) {
        await this.wallet.credit(mine.coachId, share, {
          kind: 'tuition_income',
          description: `دریافت شهریهٔ ${periodName(mine.period)} از درگاه`,
          idempotencyKey: `payment:${p.id}`,
          ref: { type: 'tuition', id: mine.id },
        });
      }
      await this.revenue.record({ service: 'tuition', ref: { type: 'tuition', id: mine.id }, gross: mine.amount, coach: share });
      if (doc.paymentId !== p.id) await this.notifyCoach(mine, share);
      return;
    }
    // Already paid another way: the gateway money goes back to the payer's wallet.
    await this.wallet.credit(p.userId, p.amount, {
      kind: 'refund',
      description: `بازگشت پرداخت تکراری شهریهٔ ${periodName(doc.period)}`,
      idempotencyKey: `payment-refund:${p.id}`,
      ref: { type: 'tuition', id: doc.id },
    });
  }

  /** The student's class fees for the previous and current month (paid or not). */
  async list(user: UserDocument, studentId?: string) {
    const sid = await this.resolveStudent(user, studentId);
    const today = tehranDate();
    const periods = [periodOf(today, 1), periodOf(today)];
    const classes = await this.classes.find({ studentIds: sid, active: true }).sort({ createdAt: 1 }).lean();
    const docs = await this.tuition.find({ studentId: sid, classId: { $in: classes.map((c) => c._id) }, period: { $in: periods } });
    const byKey = new Map(docs.map((d) => [`${d.classId}:${d.period}`, d]));
    const coaches = await this.roster.people(classes.map((c) => c.coachId), 'coach');
    const { tuitionDueDay } = await this.settings.get();
    return classes.flatMap((c) =>
      periods.map((period) => {
        const d = byKey.get(`${c._id}:${period}`);
        const paid = d?.status === 'paid';
        return {
          classId: String(c._id),
          classTitle: c.title,
          coachId: String(c.coachId),
          coachName: coaches.get(String(c.coachId))?.name ?? '',
          studentId: String(sid),
          period,
          periodName: periodName(period),
          current: period === periods[1],
          amount: paid ? d.amount : c.feeToman,
          status: paid ? ('paid' as const) : ('unpaid' as const),
          dueDay: tuitionDueDay,
          ...(paid ? { method: d.method, paidAt: d.paidAt } : {}),
        };
      }),
    );
  }
}
