import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { toPersianDigits } from '@seko/shared';
import { ParentLink, TrainingClass } from '../training/training.schemas.js';
import { RosterService } from '../training/roster.service.js';
import { TuitionPayment, periodName, periodOf } from '../tuition/tuition.schema.js';
import { SettingsService } from '../settings/settings.module.js';
import { WalletEntry, type WalletEntryDocument, toEntryDto } from '../wallet/wallet.schema.js';
import { User } from '../users/user.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SMS_PROVIDER, type SmsProvider } from '../sms/sms.provider.js';
import { AppException } from '../common/errors.js';
import { addDays, jalaliMonthStart, tehranDate, tehranInstant } from '../training/tehran.js';
import { REMINDER_INTERVAL_MS, TuitionReminder } from './reminder.schema.js';

/** How many Jalali months the finance page can switch between (current included). */
export const FINANCE_MONTHS = 12;

export type ReminderInput = { all: true } | { classId: string; studentId: string; period: string };

interface ClassLite {
  _id: Types.ObjectId;
  title: string;
  feeToman: number;
  studentIds: Types.ObjectId[];
  createdAt: Date;
}

export interface UnpaidRow {
  classId: string;
  classTitle: string;
  studentId: string;
  studentName: string;
  period: string;
  periodName: string;
  amount: number;
  status: 'due' | 'overdue';
  /** Tehran calendar date (YYYY-MM-DD) of the due day. */
  dueDate: string;
  remindedAt?: Date;
}

const invalidPeriod = () => new AppException('INVALID_PERIOD', 'ماه انتخاب‌شده معتبر نیست.', 400);
const isDup = (e: unknown) => (e as { code?: number })?.code === 11000;
const faToman = (n: number) => toPersianDigits(n.toLocaleString('en-US')).replace(/,/g, '٬');
const faPeriod = (p: string) => toPersianDigits(periodName(p));

/** Monthly bounds of a Jalali month that starts on `start` (Tehran date). */
function monthBounds(start: string) {
  const next = jalaliMonthStart(addDays(start, 32));
  return { start, period: periodOf(start), from: tehranInstant(start, '00:00'), to: tehranInstant(next, '00:00') };
}

/** Coach finance report (tuition received, per class, unpaid fees) and payment reminders. */
/** Reminder SMS in flight at once. */
export const REMINDER_SMS_CONCURRENCY = 2;
type SmsJob = { mobile: string; text: string };

@Injectable()
export class CoachFinanceService {
  private readonly log = new Logger(CoachFinanceService.name);

  constructor(
    @InjectModel(TrainingClass.name) private readonly classes: Model<TrainingClass>,
    @InjectModel(ParentLink.name) private readonly links: Model<ParentLink>,
    @InjectModel(TuitionPayment.name) private readonly tuition: Model<TuitionPayment>,
    @InjectModel(WalletEntry.name) private readonly walletEntries: Model<WalletEntry>,
    @InjectModel(TuitionReminder.name) private readonly reminders: Model<TuitionReminder>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly roster: RosterService,
    private readonly notifications: NotificationsService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
    private readonly settings: SettingsService,
  ) {}

  async overview(coachId: Types.ObjectId, period?: string, now = new Date()) {
    const today = tehranDate(now);
    const months = Array.from({ length: FINANCE_MONTHS }, (_, i) => monthBounds(jalaliMonthStart(today, FINANCE_MONTHS - 1 - i)));
    const selected = months.find((m) => m.period === (period ?? periodOf(today)));
    if (!selected) throw invalidPeriod();

    const [income, classes, recent] = await Promise.all([
      this.walletEntries
        .find({ userId: coachId, kind: 'tuition_income', createdAt: { $gte: months[0].from, $lt: months.at(-1)!.to } }, { amount: 1, createdAt: 1 })
        .lean(),
      this.activeClasses(coachId),
      this.walletEntries.find({ userId: coachId, kind: 'tuition_income' }).sort({ createdAt: -1, _id: -1 }).limit(10).exec(),
    ]);
    const monthTotals = months.map((m) => ({
      period: m.period,
      periodName: periodName(m.period),
      toman: income.filter((r) => r.createdAt >= m.from && r.createdAt < m.to).reduce((s, r) => s + r.amount, 0),
    }));

    const inMonth = classes.filter((c) => c.createdAt < selected.to);
    const paid = await this.tuition
      .find({ coachId, status: 'paid', period: selected.period, classId: { $in: inMonth.map((c) => c._id) } }, { classId: 1, studentId: 1, amount: 1 })
      .lean();
    const classRows = inMonth.map((c) => {
      const mine = paid.filter((p) => p.classId.equals(c._id));
      const paidIds = new Set(mine.map((p) => String(p.studentId)));
      return {
        classId: String(c._id),
        title: c.title,
        feeToman: c.feeToman,
        enrolled: c.studentIds.length,
        paidCount: mine.length,
        unpaidCount: c.studentIds.filter((s) => !paidIds.has(String(s))).length,
        received: mine.reduce((s, p) => s + p.amount, 0),
      };
    });

    const { tuitionDueDay } = await this.settings.get();
    const unpaid = await this.unpaid(coachId, classes, today, tuitionDueDay);
    return {
      months: monthTotals,
      summary: {
        period: selected.period,
        periodName: periodName(selected.period),
        current: selected.period === periodOf(today),
        received: monthTotals.find((m) => m.period === selected.period)!.toman,
        expected: inMonth.reduce((s, c) => s + c.feeToman * c.studentIds.length, 0),
        outstanding: unpaid.reduce((s, r) => s + r.amount, 0),
        overdueStudents: new Set(unpaid.filter((r) => r.status === 'overdue').map((r) => r.studentId)).size,
        dueDay: tuitionDueDay,
      },
      classes: classRows,
      unpaid,
      recent: recent.map((e: WalletEntryDocument) => toEntryDto(e)),
    };
  }

  private activeClasses(coachId: Types.ObjectId): Promise<ClassLite[]> {
    return this.classes
      .find({ coachId, active: true }, { title: 1, feeToman: 1, studentIds: 1, createdAt: 1 })
      .sort({ createdAt: 1 })
      .lean() as unknown as Promise<ClassLite[]>;
  }

  /**
   * Unpaid fees of the previous and the current Jalali month for students enrolled now (same rule as the
   * dashboard's overdueTuition): due on the admin's `tuitionDueDay` (default TUITION_DUE_DAY), overdue after it; a class created after a month's
   * due date owes nothing for that month.
   */
  private async unpaid(coachId: Types.ObjectId, classes: ClassLite[], today: string, dueDay?: number): Promise<UnpaidRow[]> {
    dueDay ??= (await this.settings.get()).tuitionDueDay;
    const periods = [1, 0].map((back) => {
      const start = jalaliMonthStart(today, back);
      const due = addDays(start, dueDay - 1);
      return { period: periodOf(start), due, dueEnd: tehranInstant(addDays(due, 1), '00:00') };
    });
    if (!classes.length) return [];
    const keyOf = (c: unknown, s: unknown, p: string) => `${c}:${s}:${p}`;
    const [paid, sent] = await Promise.all([
      this.tuition.find({ coachId, status: 'paid', period: { $in: periods.map((p) => p.period) } }, { classId: 1, studentId: 1, period: 1 }).lean(),
      this.reminders.find({ coachId, period: { $in: periods.map((p) => p.period) } }, { classId: 1, studentId: 1, period: 1, sentAt: 1 }).lean(),
    ]);
    const paidKeys = new Set(paid.map((d) => keyOf(d.classId, d.studentId, d.period)));
    const sentAt = new Map(sent.map((d) => [keyOf(d.classId, d.studentId, d.period), d.sentAt]));
    const people = await this.roster.people(classes.flatMap((c) => c.studentIds), 'student');
    const rows: UnpaidRow[] = [];
    for (const p of periods) {
      for (const c of classes) {
        if (c.createdAt >= p.dueEnd) continue;
        for (const s of c.studentIds) {
          const key = keyOf(c._id, s, p.period);
          if (paidKeys.has(key)) continue;
          const remindedAt = sentAt.get(key);
          rows.push({
            classId: String(c._id),
            classTitle: c.title,
            studentId: String(s),
            studentName: people.get(String(s))?.name ?? '',
            period: p.period,
            periodName: periodName(p.period),
            amount: c.feeToman,
            status: today > p.due ? 'overdue' : 'due',
            dueDate: p.due,
            ...(remindedAt ? { remindedAt } : {}),
          });
        }
      }
    }
    // Overdue first, older month first, then by name.
    return rows.sort((a, b) => (a.status === b.status ? 0 : a.status === 'overdue' ? -1 : 1) || a.period.localeCompare(b.period) || a.studentName.localeCompare(b.studentName, 'fa'));
  }

  /** Sends «یادآور پرداخت» for one unpaid fee or for every overdue fee. Single + already reminded → 409. */
  async remind(coachId: Types.ObjectId, input: ReminderInput, now = new Date()) {
    const today = tehranDate(now);
    const rows = await this.unpaid(coachId, await this.activeClasses(coachId), today);
    let targets: UnpaidRow[];
    if ('all' in input) {
      targets = rows.filter((r) => r.status === 'overdue');
    } else {
      if (![periodOf(today, 1), periodOf(today)].includes(input.period)) {
        throw new AppException('INVALID_PERIOD', 'یادآور فقط برای شهریهٔ ماه قبل یا ماه جاری ارسال می‌شود.', 400);
      }
      const row = rows.find((r) => r.classId === input.classId && r.studentId === input.studentId && r.period === input.period);
      if (!row) {
        const isPaid =
          isValidObjectId(input.classId) &&
          isValidObjectId(input.studentId) &&
          (await this.tuition.exists({ coachId, classId: new Types.ObjectId(input.classId), studentId: new Types.ObjectId(input.studentId), period: input.period, status: 'paid' }));
        if (isPaid) throw new AppException('TUITION_ALREADY_PAID', 'این شهریه پرداخت شده است.', 409);
        throw new AppException('TUITION_NOT_FOUND', 'شهریهٔ پرداخت‌نشده‌ای برای این هنرجو یافت نشد.', 404);
      }
      targets = [row];
    }

    const claimed: UnpaidRow[] = [];
    for (const row of targets) if (await this.claim(coachId, row, now)) claimed.push(row);
    // One message per student (and their parents), listing every fee reminded now.
    const byStudent = new Map<string, UnpaidRow[]>();
    for (const row of claimed) byStudent.set(row.studentId, [...(byStudent.get(row.studentId) ?? []), row]);
    const texts: SmsJob[] = [];
    for (const rows of byStudent.values()) texts.push(...(await this.deliver(rows)));
    // In the background, a few at a time: «همه» can mean dozens of messages and Kavenegar rate-limits bursts.
    void this.sendSms(texts);
    const sent = claimed.length;
    const skipped = targets.length - sent;
    if (!('all' in input) && skipped) {
      throw new AppException('REMINDER_TOO_SOON', 'برای این شهریه در ۲۴ ساعت گذشته یادآور فرستاده شده است.', 409);
    }
    return { sent, skipped };
  }

  /** Atomically records the reminder unless one was sent in the last 24 h (then the upsert hits the unique key). */
  private async claim(coachId: Types.ObjectId, row: UnpaidRow, now: Date): Promise<boolean> {
    const key = { classId: new Types.ObjectId(row.classId), studentId: new Types.ObjectId(row.studentId), period: row.period };
    try {
      await this.reminders.updateOne(
        { ...key, sentAt: { $lte: new Date(now.getTime() - REMINDER_INTERVAL_MS) } },
        { $set: { sentAt: now, coachId }, $inc: { count: 1 }, $setOnInsert: key },
        { upsert: true },
      );
      return true;
    } catch (e) {
      if (isDup(e)) return false;
      throw e;
    }
  }

  private async sendSms(jobs: SmsJob[]) {
    const queue = [...jobs];
    const worker = async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        await this.sms.sendText(job.mobile, job.text).catch((e) => this.log.error(`reminder SMS failed: ${e}`));
      }
    };
    await Promise.all(Array.from({ length: Math.min(REMINDER_SMS_CONCURRENCY, queue.length) }, worker));
  }

  /** Notifies the student and linked parents in-app; returns the SMS to send. */
  private async deliver(rows: UnpaidRow[]): Promise<SmsJob[]> {
    const [row] = rows;
    const studentId = new Types.ObjectId(row.studentId);
    const parentIds = (await this.links.find({ studentId }, { parentId: 1 }).lean()).map((l) => l.parentId);
    const recipients = [studentId, ...parentIds];
    const fee = (r: UnpaidRow) => `«${r.classTitle}» — ${faPeriod(r.period)}`;
    const text =
      rows.length === 1
        ? `شهریهٔ ${row.studentName} برای ${fee(row)}: ${faToman(row.amount)} تومان هنوز پرداخت نشده است.`
        : `${row.studentName}: ${toPersianDigits(String(rows.length))} شهریهٔ پرداخت‌نشده (${rows.map(fee).join('، ')})؛ جمع ${faToman(rows.reduce((s, r) => s + r.amount, 0))} تومان.`;
    await this.notifications.notifyMany(recipients, {
      type: 'tuition_reminder',
      title: 'یادآور پرداخت شهریه',
      body: text,
      link: '/payments',
      data: { studentId: row.studentId, classId: row.classId, period: row.period, count: rows.length },
    });
    const mobiles = (await this.users.find({ _id: { $in: recipients } }, { mobile: 1 }).lean()).map((u) => u.mobile);
    const sms = `سکو: ${text} پرداخت از بخش «پرداخت‌ها».`;
    return mobiles.map((mobile) => ({ mobile, text: sms }));
  }
}
