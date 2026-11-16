import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, Types } from 'mongoose';
import type { AttendanceStatus } from '@seko/shared';
import { Application } from '../registrations/application.schema.js';
import { ClassSession, SkillProgress, TrainingClass, TrainingProgram } from './training.schemas.js';
import { RosterService, oid } from './roster.service.js';
import { rateOf } from './insights.service.js';
import { SessionsService } from './sessions.service.js';
import { nextMeeting } from './family.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { JALALI_MONTHS, addDays, jalali, jalaliMonthStart, tehranDate, tehranInstant, weekStart } from './tehran.js';

/** Weekly attendance goal shown on board 04 («بالای هدف ۸۵٪»). */
export const ATTENDANCE_TARGET = 85;
const NEAR_BADGE_MIN = 85;
const ABSENT_STREAK_ALERT = 3;
const PROGRAM_STALE_DAYS = 7;

/** Board 04 aggregate for the coach home. */
@Injectable()
export class CoachDashboardService {
  constructor(
    @InjectModel(TrainingClass.name) private readonly classes: Model<TrainingClass>,
    @InjectModel(ClassSession.name) private readonly sessions: Model<ClassSession>,
    @InjectModel(SkillProgress.name) private readonly progress: Model<SkillProgress>,
    @InjectModel(TrainingProgram.name) private readonly programs: Model<TrainingProgram>,
    @InjectModel(Application.name) private readonly applications: Model<Application>,
    private readonly roster: RosterService,
    private readonly sessionsService: SessionsService,
    private readonly notifications: NotificationsService,
  ) {}

  async build(coach: { _id: Types.ObjectId; firstName?: string }, now = new Date()) {
    const coachId = coach._id;
    const today = tehranDate(now);
    const monthStart = jalaliMonthStart(today);
    const prevMonthStart = jalaliMonthStart(today, 1);
    const prevMonthSameDay = addDays(prevMonthStart, jalali(today).d - 1);

    const studentIds = await this.roster.studentIdsOf(coachId);
    const [classes, day, thisMonth, lastMonth, weekly, newThisMonth, nearBadge, attention, unread, person] = await Promise.all([
      this.classes.find({ coachId, active: true }).lean(),
      this.sessionsService.day(coachId, today),
      this.rate(coachId, monthStart, today),
      this.rate(coachId, prevMonthStart, prevMonthSameDay),
      this.weekly(coachId, today),
      this.applications.countDocuments({
        role: 'student',
        status: 'approved',
        'data.coachUserId': coachId,
        decidedAt: { $gte: tehranInstant(monthStart, '00:00') },
      }),
      this.nearBadge(coachId, studentIds),
      this.attention(coachId, studentIds, now),
      this.notifications.unreadCount(coachId),
      this.roster.person(coachId, 'coach'),
    ]);

    const programTitles = await this.programTitles(classes.map((c) => c.programId).filter((x): x is Types.ObjectId => !!x));
    const classById = new Map(classes.map((c) => [String(c._id), c]));
    const nowTime = new Date(now.getTime() + 3.5 * 3_600_000).toISOString().slice(11, 16);
    let nextMarked = false;
    const todayItems = day.items.map((it) => {
      const c = classById.get(it.classId);
      let state: 'recorded' | 'unrecorded' | 'next' | 'upcoming';
      if (it.recorded) state = 'recorded';
      else if (it.end <= nowTime) state = 'unrecorded';
      else if (!nextMarked) {
        state = 'next';
        nextMarked = true;
      } else state = 'upcoming';
      return { ...it, state, programTitle: c?.programId ? programTitles.get(String(c.programId)) : undefined };
    });

    const next = nextMeeting(classes, now);
    const revenueMonthly = this.revenue(classes, today);
    const revenueNow = revenueMonthly.at(-1)!.toman;
    const revenuePrev = revenueMonthly.at(-2)!.toman;

    return {
      firstName: (person.name || coach.firstName || '').split(' ')[0],
      date: today,
      todayClassCount: day.items.length,
      nextSession: next
        ? {
            ...next,
            startsInMinutes: Math.max(0, Math.round((next.startsAt.getTime() - now.getTime()) / 60_000)),
            studentCount: classById.get(next.classId)?.studentIds.length ?? 0,
            programTitle: (() => {
              const pid = classById.get(next.classId)?.programId;
              return pid ? programTitles.get(String(pid)) : undefined;
            })(),
          }
        : null,
      stats: {
        activeStudents: { value: studentIds.length, newThisMonth },
        attendanceRate: {
          value: thisMonth,
          deltaVsLastMonth: thisMonth !== null && lastMonth !== null ? thisMonth - lastMonth : null,
        },
        revenue: {
          estimated: true,
          toman: revenueNow,
          deltaPercent: revenuePrev ? Math.round(((revenueNow - revenuePrev) / revenuePrev) * 1000) / 10 : null,
        },
        // Real invoices come with the finance/wallet track.
        overdueTuition: { estimated: true, students: 0, toman: 0 },
      },
      attendanceWeekly: weekly,
      attendanceTarget: ATTENDANCE_TARGET,
      revenueMonthly,
      today: todayItems,
      nearBadge,
      attention,
      badges: { studentRequests: attention.pendingRequests, unreadNotifications: unread },
    };
  }

  private async rate(coachId: Types.ObjectId, from: string, to: string): Promise<number | null> {
    const [r] = await this.sessions.aggregate<{ attended: number; total: number }>([
      { $match: { coachId, date: { $gte: from, $lte: to } } },
      { $unwind: '$attendance' },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          attended: { $sum: { $cond: [{ $in: ['$attendance.status', ['present', 'late']] }, 1, 0] } },
        },
      },
    ]);
    return r ? rateOf(r.attended, r.total) : null;
  }

  /** Last 8 Tehran weeks (Saturday-based), oldest first. */
  private async weekly(coachId: Types.ObjectId, today: string) {
    const current = weekStart(today);
    const starts = Array.from({ length: 8 }, (_, i) => addDays(current, -7 * (7 - i)));
    const rows = await this.sessions.aggregate<{ _id: string; status: AttendanceStatus; n: number }>([
      { $match: { coachId, date: { $gte: starts[0], $lte: addDays(current, 6) } } },
      { $unwind: '$attendance' },
      { $group: { _id: { date: '$date', status: '$attendance.status' }, n: { $sum: 1 } } },
      { $project: { _id: '$_id.date', status: '$_id.status', n: 1 } },
    ]);
    return starts.map((ws, i) => {
      const we = addDays(ws, 6);
      let attended = 0;
      let total = 0;
      for (const r of rows) {
        if (r._id < ws || r._id > we) continue;
        total += r.n;
        if (r.status !== 'absent') attended += r.n;
      }
      return { week: i + 1, weekStart: ws, rate: rateOf(attended, total) };
    });
  }

  /**
   * Expected tuition per Jalali month (last 6, oldest first): Σ fee × current enrolment of the
   * classes that existed by the end of that month. An estimate until the finance track lands.
   */
  private revenue(classes: { feeToman: number; studentIds: unknown[]; createdAt: Date }[], today: string) {
    return Array.from({ length: 6 }, (_, i) => 5 - i).map((back) => {
      const start = jalaliMonthStart(today, back);
      const end = back === 0 ? today : addDays(jalaliMonthStart(today, back - 1), -1);
      const endInstant = tehranInstant(addDays(end, 1), '00:00');
      const j = jalali(start);
      return {
        year: j.y,
        month: j.m,
        monthName: JALALI_MONTHS[j.m - 1],
        toman: classes.filter((c) => c.createdAt < endInstant).reduce((s, c) => s + c.feeToman * c.studentIds.length, 0),
      };
    });
  }

  private async nearBadge(coachId: Types.ObjectId, studentIds: Types.ObjectId[]) {
    const rows = await this.progress
      .find({ studentId: { $in: studentIds }, value: { $gte: NEAR_BADGE_MIN, $lt: 100 } })
      .sort({ value: -1, updatedAt: -1 })
      .limit(4)
      .lean();
    const people = await this.roster.people(rows.map((r) => r.studentId), 'student');
    return rows.map((r) => ({
      studentId: String(r.studentId),
      name: people.get(String(r.studentId))?.name ?? '',
      skillKey: r.skillKey,
      skillName: r.skillName,
      value: r.value,
    }));
  }

  private async attention(coachId: Types.ObjectId, studentIds: Types.ObjectId[], now: Date) {
    const [streaks, pendingRequests, stale] = await Promise.all([
      this.sessionsService.absentStreaks(coachId, studentIds),
      this.applications.countDocuments({ role: 'student', status: 'pending', 'data.coachUserId': coachId }),
      this.programs
        .find({
          coachId,
          updatedAt: { $lt: new Date(now.getTime() - PROGRAM_STALE_DAYS * 86_400_000) },
          $or: [{ 'studentIds.0': { $exists: true } }, { 'classIds.0': { $exists: true } }],
        })
        .limit(3)
        .lean(),
    ]);
    const alerts = [...streaks].filter(([, n]) => n >= ABSENT_STREAK_ALERT);
    const people = await this.roster.people(alerts.map(([id]) => id), 'student');
    const classes = await this.classes
      .find({ coachId, active: true, studentIds: { $in: alerts.map(([id]) => oid(id)) } }, { title: 1, studentIds: 1 })
      .lean();
    return {
      absentStreaks: alerts
        .sort((a, b) => b[1] - a[1])
        .map(([id, count]) => ({
          studentId: id,
          name: people.get(id)?.name ?? '',
          count,
          classTitle: classes.find((c) => c.studentIds.some((s) => String(s) === id))?.title ?? '',
        })),
      pendingRequests,
      programsToUpdate: stale.map((p) => ({ programId: String(p._id), title: p.title, updatedAt: p.updatedAt })),
    };
  }

  private async programTitles(ids: Types.ObjectId[]) {
    const list = await this.programs.find({ _id: { $in: ids } }, { title: 1 }).lean();
    return new Map(list.map((p) => [String(p._id), p.title]));
  }
}

