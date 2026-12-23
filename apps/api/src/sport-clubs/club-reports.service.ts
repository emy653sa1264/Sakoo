import { Inject, Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Redis } from 'ioredis';
import { type Connection, type Model, Types } from 'mongoose';
import {
  WalletEntryKindLabels,
  toPersianDigits,
  type AnnouncementAudience,
  type AnnouncementDto,
  type AnnouncementInput,
  type AttendanceCounts,
  type AttendanceStatus,
  type ClubAttendanceDto,
  type ClubClassRow,
  type ClubFinanceDto,
  type ClubJoinRow,
  type ClubProgramRow,
  type ClubProgressRow,
  type OrgReportDto,
  type WalletEntryKind,
} from '@seko/shared';
import { REDIS } from '../common/redis.module.js';
import { rateLimitWait, tooManyRequests } from '../common/rate-limit.js';
import { groupBy } from '../common/group-by.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ReferenceService } from '../reference/reference.service.js';
import { currentWeek } from '../training/programs.service.js';
import { JALALI_MONTHS, addDays, jalali, jalaliMonthStart, tehranDate, tehranInstant } from '../training/tehran.js';
import type { ClassSession, CoachLink, SkillProgress, TrainingClass, TrainingProgram } from '../training/training.schemas.js';
import type { UserDocument } from '../users/user.schema.js';
import { SportClubsService } from './sport-clubs.service.js';

type Row<T> = T & { _id: Types.ObjectId };

@Schema({ collection: 'club_announcements', timestamps: { createdAt: true, updatedAt: false } })
export class ClubAnnouncement {
  @Prop({ type: Types.ObjectId, required: true, index: true }) clubId: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) body: string;
  @Prop({ required: true, type: String }) audience: AnnouncementAudience;
  @Prop({ required: true }) recipients: number;
  createdAt: Date;
}
export const ClubAnnouncementSchema = SchemaFactory.createForClass(ClubAnnouncement);

/** Announcements one club may send per day. */
export const ANNOUNCEMENTS_PER_DAY = 5;

/** [first, last] day and the name of the Jalali month `back` months ago. */
function monthOf(back: number) {
  const from = jalaliMonthStart(tehranDate(), back);
  const { y, m } = jalali(from);
  return { from, to: addDays(jalaliMonthStart(addDays(from, 32)), -1), label: `${JALALI_MONTHS[m - 1]} ${toPersianDigits(y)}` };
}

function count(sessions: Pick<ClassSession, 'attendance'>[]): AttendanceCounts {
  const n: Record<AttendanceStatus, number> = { present: 0, late: 0, absent: 0 };
  for (const s of sessions) for (const a of s.attendance) n[a.status]++;
  const marks = n.present + n.late + n.absent;
  return { sessions: sessions.length, ...n, rate: marks ? Math.round(((n.present + n.late) / marks) * 100) : null };
}
const average = (values: number[]) => (values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null);

/** Read-only reports built from what a club's active coaches record. Nothing about a coach's own income is exposed. */
@Injectable()
export class ClubReportsService {
  constructor(
    @InjectModel(ClubAnnouncement.name) private readonly announcements: Model<ClubAnnouncement>,
    @InjectConnection() private readonly connection: Connection,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly clubs: SportClubsService,
    private readonly notifications: NotificationsService,
    private readonly ref: ReferenceService,
  ) {}

  private async rows<T>(collection: string, filter: Record<string, unknown>, sort: Record<string, 1 | -1> = { createdAt: 1 }) {
    return (await this.connection.collection(collection).find(filter).sort(sort).toArray()) as unknown as Row<T>[];
  }
  private classesOf(coachIds: Types.ObjectId[]) {
    return this.rows<TrainingClass>('training_classes', { coachId: { $in: coachIds }, active: true });
  }
  /** Programs still running. */
  private async programsOf(coachIds: Types.ObjectId[]) {
    const today = tehranDate();
    return (await this.rows<TrainingProgram>('training_programs', { coachId: { $in: coachIds } })).filter((p) => addDays(p.startsOn, p.weeks * 7) > today);
  }
  private sessionsOf(coachIds: Types.ObjectId[], from: string, to: string) {
    return this.rows<ClassSession>('class_sessions', { coachId: { $in: coachIds }, date: { $gte: from, $lte: to }, 'attendance.0': { $exists: true } });
  }
  private discipline(id: string) {
    return this.ref.disciplineName(id) ?? id;
  }
  /** The manager's club and the names of its active coaches. */
  private async club(manager: UserDocument) {
    const club = await this.clubs.myClub(manager);
    const names = new Map((await this.clubs.coaches(manager)).map((c) => [c.id, c.name]));
    return { club, coachIds: club.coachIds, nameOf: (id: unknown) => names.get(String(id)) ?? '' };
  }

  /* ---------- club manager ---------- */

  async classes(manager: UserDocument): Promise<ClubClassRow[]> {
    const { coachIds, nameOf } = await this.club(manager);
    return (await this.classesOf(coachIds)).map((c) => ({
      id: String(c._id),
      title: c.title,
      disciplineName: this.discipline(c.disciplineId),
      level: c.level,
      location: c.location,
      schedule: c.schedule.map((s) => ({ weekday: s.weekday, start: s.start, end: s.end })),
      capacity: c.capacity,
      students: c.studentIds.length,
      coachName: nameOf(c.coachId),
    }));
  }

  async programs(manager: UserDocument): Promise<ClubProgramRow[]> {
    const { coachIds, nameOf } = await this.club(manager);
    return (await this.programsOf(coachIds)).map((p) => ({
      id: String(p._id),
      title: p.title,
      disciplineName: this.discipline(p.disciplineId),
      level: p.level,
      weeks: p.weeks,
      currentWeek: currentWeek(p),
      sessionsPerWeek: p.sessionsPerWeek,
      students: p.studentIds.length,
      coachName: nameOf(p.coachId),
    }));
  }

  async attendance(manager: UserDocument, back: number): Promise<ClubAttendanceDto> {
    const { coachIds, nameOf } = await this.club(manager);
    const { from, to, label } = monthOf(back);
    const sessions = await this.sessionsOf(coachIds, from, to);
    const byClass = groupBy(sessions, (s) => String(s.classId));
    // Closed classes too: they may have met in that month.
    const classes = await this.rows<TrainingClass>('training_classes', { _id: { $in: [...byClass.keys()].map((id) => new Types.ObjectId(id)) } });
    return { label, total: count(sessions), rows: classes.map((c) => ({ id: String(c._id), title: c.title, coachName: nameOf(c.coachId), ...count(byClass.get(String(c._id))!) })) };
  }

  async progress(manager: UserDocument): Promise<ClubProgressRow[]> {
    const { coachIds } = await this.club(manager);
    const [students, skills] = await Promise.all([this.clubs.students(manager, {}), this.rows<SkillProgress>('skill_progress', { coachId: { $in: coachIds } }, { updatedAt: -1 })]);
    // Only what this club's coach recorded for a student who still trains with them.
    const byPair = groupBy(skills, (s) => `${s.studentId}:${s.coachId}`);
    return students.flatMap((s) => {
      const mine = byPair.get(`${s.id}:${s.coachId}`);
      return mine ? [{ studentId: s.id, name: s.name, coachName: s.coachName, skills: mine.length, average: average(mine.map((x) => x.value))!, updatedAt: mine[0]!.updatedAt.toISOString() }] : [];
    });
  }

  /** The club's own wallet by Jalali month. Top-ups and withdrawals only move money and are left out. */
  async finance(manager: UserDocument, count: number): Promise<ClubFinanceDto> {
    await this.clubs.myClub(manager);
    const today = tehranDate();
    const starts = Array.from({ length: count }, (_, i) => jalaliMonthStart(today, count - 1 - i));
    const all = this.connection.collection('wallet_entries');
    const [entries, last] = await Promise.all([
      all.find({ userId: manager._id, createdAt: { $gte: tehranInstant(starts[0]!, '00:00') }, kind: { $nin: ['topup', 'withdrawal', 'withdrawal_refund', 'adjustment'] } }).toArray(),
      all.findOne({ userId: manager._id }, { sort: { seq: -1 } }),
    ]);
    const months = starts.map((s) => ({ label: JALALI_MONTHS[jalali(s).m - 1]!, income: 0, expense: 0 }));
    const kinds = new Map<string, number>();
    for (const e of entries) {
      const day = tehranDate(e.createdAt as Date);
      const m = months[starts.filter((s) => day >= s).length - 1]!;
      const amount = e.amount as number;
      if (amount > 0) m.income += amount;
      else m.expense -= amount;
      const label = WalletEntryKindLabels[e.kind as WalletEntryKind] ?? 'سایر';
      kinds.set(label, (kinds.get(label) ?? 0) + amount);
    }
    return {
      balance: (last?.balanceAfter as number | undefined) ?? 0,
      income: months.reduce((n, m) => n + m.income, 0),
      expense: months.reduce((n, m) => n + m.expense, 0),
      months,
      kinds: [...kinds].map(([label, total]) => ({ label, total })).sort((a, b) => b.total - a.total),
    };
  }

  /** Students who joined one of the club's coaches in the last `days` days, newest first. */
  async joins(manager: UserDocument, days: number): Promise<ClubJoinRow[]> {
    const since = Date.now() - days * 86_400_000;
    return (await this.clubs.students(manager, {}))
      .filter((s) => s.since && s.since.getTime() >= since)
      .sort((a, b) => b.since!.getTime() - a.since!.getTime())
      .map((s) => ({ name: s.name, coachName: s.coachName, since: s.since!.toISOString() }));
  }

  async announcementList(manager: UserDocument): Promise<AnnouncementDto[]> {
    const club = await this.clubs.myClub(manager);
    return (await this.announcements.find({ clubId: club._id }).sort({ createdAt: -1 }).limit(50)).map((a) => ({
      id: a.id as string,
      title: a.title,
      body: a.body,
      audience: a.audience,
      recipients: a.recipients,
      createdAt: a.createdAt.toISOString(),
    }));
  }

  async announce(manager: UserDocument, input: AnnouncementInput): Promise<AnnouncementDto> {
    const club = await this.clubs.myClub(manager);
    if (await rateLimitWait(this.redis, `club-announce:${club.id}`, ANNOUNCEMENTS_PER_DAY, 86_400)) throw tooManyRequests();
    const to: Types.ObjectId[] = [];
    if (input.audience !== 'students') to.push(...club.coachIds);
    if (input.audience !== 'coaches') {
      const students = (await this.rows<CoachLink>('coach_links', { coachId: { $in: club.coachIds }, status: 'active' })).map((l) => l.studentId);
      const parents = await this.connection.collection('parent_links').distinct('parentId', { studentId: { $in: students } });
      to.push(...students, ...(parents as Types.ObjectId[]));
    }
    const unique = [...new Set(to.map(String))];
    await this.notifications.notifyMany(unique, { type: 'club_announcement', title: `${club.name}: ${input.title}`, body: input.body });
    const a = await this.announcements.create({ clubId: club._id, ...input, recipients: unique.length });
    return { id: a.id as string, ...input, recipients: unique.length, createdAt: a.createdAt.toISOString() };
  }

  /* ---------- organization: numbers only, never a student's name ---------- */

  async orgReport(user: UserDocument, back: number): Promise<OrgReportDto> {
    const clubs = await this.clubs.orgClubDocs(user);
    const coachIds = [...new Map(clubs.flatMap((c) => c.coachIds).map((id) => [String(id), id])).values()];
    const { from, to, label } = monthOf(back);
    const [classes, programs, sessions, skills, links] = await Promise.all([
      this.classesOf(coachIds),
      this.programsOf(coachIds),
      this.sessionsOf(coachIds, from, to),
      this.rows<SkillProgress>('skill_progress', { coachId: { $in: coachIds } }),
      this.rows<CoachLink>('coach_links', { coachId: { $in: coachIds }, status: 'active' }),
    ]);
    const disciplines = groupBy([...classes.map((c) => ({ id: c.disciplineId, c })), ...programs.map((p) => ({ id: p.disciplineId, c: null }))], (x) => x.id);
    return {
      label,
      clubs: clubs.map((club) => {
        const ids = new Set(club.coachIds.map(String));
        const mine = <T extends { coachId: Types.ObjectId }>(list: T[]) => list.filter((x) => ids.has(String(x.coachId)));
        return {
          id: club.id as string,
          name: club.name,
          cityName: this.ref.cityName(club.cityId) ?? '',
          coaches: ids.size,
          students: new Set(mine(links).map((l) => String(l.studentId))).size,
          classes: mine(classes).length,
          programs: mine(programs).length,
          attendanceRate: count(mine(sessions)).rate,
          averageProgress: average(mine(skills).map((s) => s.value)),
        };
      }),
      disciplines: [...disciplines].map(([id, list]) => {
        const cls = list.flatMap((x) => (x.c ? [x.c] : []));
        return {
          name: this.discipline(id),
          classes: cls.length,
          capacity: cls.reduce((n, c) => n + c.capacity, 0),
          students: new Set(cls.flatMap((c) => c.studentIds.map(String))).size,
          programs: list.length - cls.length,
        };
      }),
    };
  }
}
