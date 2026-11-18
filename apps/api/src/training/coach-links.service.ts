import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { Redis } from 'ioredis';
import { Application, ApplicationEvents, type ApplicationStatusChangedEvent } from '../registrations/application.schema.js';
import { User } from '../users/user.schema.js';
import { REDIS } from '../common/redis.module.js';
import { AppException } from '../common/errors.js';
import { rateLimitWait, tooManyRequests } from '../common/rate-limit.js';
import { DomainEvents, type CoachLinkChangedEvent } from '../notifications/domain-events.js';
import { CoachLink, type CoachLinkSource, TrainingClass, TrainingProgram } from './training.schemas.js';
import { RosterService, type Id, oid, studentNotFound } from './roster.service.js';

/** «افزودن مربی» attempts per student per day, successful or not (codes are only 4 digits: no enumeration). */
export const STUDENT_ADD_COACH_DAILY_LIMIT = 10;

const BACKFILL_MARKER = 'coach_links_backfill';
const inviteNotFound = () => new AppException('INVITE_NOT_FOUND', 'دعوتی از این مربی یافت نشد.', 404);
const isDuplicate = (e: unknown) => (e as { code?: number })?.code === 11000;

/**
 * Writes to `coach_links`: registration approvals, a student adding a coach by code, a coach inviting an existing
 * student (who must accept), and a coach removing a student. Reads live in RosterService.
 */
@Injectable()
export class CoachLinksService implements OnApplicationBootstrap {
  private readonly log = new Logger(CoachLinksService.name);

  constructor(
    @InjectModel(CoachLink.name) private readonly links: Model<CoachLink>,
    @InjectModel(Application.name) private readonly applications: Model<Application>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(TrainingClass.name) private readonly classes: Model<TrainingClass>,
    @InjectModel(TrainingProgram.name) private readonly programs: Model<TrainingProgram>,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly roster: RosterService,
    private readonly events: EventEmitter2,
  ) {}

  /**
   * One-time migration from the single-coach model. Runs once per database (a marker in `migrations`), because a
   * second run would bring back links a coach has since removed — the application still names that coach.
   */
  async onApplicationBootstrap() {
    const markers = this.links.db.collection<{ _id: string; at: Date }>('migrations');
    if (await markers.findOne({ _id: BACKFILL_MARKER })) return;
    const n = await this.backfill();
    await markers.updateOne({ _id: BACKFILL_MARKER }, { $setOnInsert: { at: new Date() } }, { upsert: true });
    if (n) this.log.log(`coach_links backfill: ${n} links created`);
  }

  /** Every approved student application with a coach → an active link (idempotent; existing links are left alone). */
  async backfill(): Promise<number> {
    const apps = await this.applications
      .find({ role: 'student', status: 'approved', 'data.coachUserId': { $exists: true } }, { userId: 1, data: 1, decidedAt: 1 })
      .lean();
    const ops = apps
      .map((a) => ({ a, coachId: (a.data as { coachUserId?: unknown }).coachUserId }))
      .filter(({ coachId }) => !!coachId)
      .map(({ a, coachId }) => ({
        updateOne: {
          filter: { studentId: a.userId, coachId: oid(coachId as Id) },
          update: { $setOnInsert: { status: 'active', source: 'registration', createdAt: a.decidedAt ?? new Date(), activatedAt: a.decidedAt ?? new Date() } },
          upsert: true,
        },
      }));
    if (!ops.length) return 0;
    const res = await this.links.collection.bulkWrite(ops, { ordered: false });
    return res.upsertedCount;
  }

  /** An admin approved a student application: the coach whose code it carries gets an active link. */
  @OnEvent(ApplicationEvents.StatusChanged, { async: true })
  async onApplicationStatus(e: ApplicationStatusChangedEvent) {
    if (e.role !== 'student' || e.status !== 'approved') return;
    try {
      const app = await this.applications.findById(e.applicationId, { userId: 1, data: 1 }).lean();
      const coachId = (app?.data as { coachUserId?: unknown } | undefined)?.coachUserId;
      if (app && coachId) await this.activate(app.userId, coachId as Id, 'registration');
    } catch (err) {
      this.log.error(`coach link on approval failed: ${err}`);
    }
  }

  /** Active link for the pair (an existing invitation becomes active: the student consented by registering). */
  async activate(studentId: Id, coachId: Id, source: CoachLinkSource) {
    const pair = { studentId: oid(studentId), coachId: oid(coachId) };
    const now = new Date();
    // An invitation becomes active now (the age of the link counts from here, not from the invite).
    const res = await this.links.updateOne({ ...pair, status: 'invited' }, { $set: { status: 'active', activatedAt: now } });
    if (res.matchedCount) return;
    try {
      await this.links.updateOne(pair, { $setOnInsert: { status: 'active', source, activatedAt: now } }, { upsert: true });
    } catch (e) {
      // A concurrent upsert of the same pair won the insert; it is already active.
      if (!isDuplicate(e)) throw e;
    }
  }

  // ---------- student ----------

  async addByCode(studentId: Types.ObjectId, coachCode: string) {
    if (await rateLimitWait(this.redis, `student-add-coach:${studentId}`, STUDENT_ADD_COACH_DAILY_LIMIT, 86_400)) {
      throw tooManyRequests();
    }
    const coach = await this.users.findOne({ roles: { $elemMatch: { role: 'coach', status: 'approved', coachCode } } }, { _id: 1 }).lean();
    if (!coach) throw new AppException('COACH_NOT_FOUND', 'مربی تأییدشده‌ای با این کد یافت نشد.', 404);
    if (coach._id.equals(studentId)) {
      throw new AppException('CANNOT_ADD_SELF', 'نمی‌توانید خودتان را به‌عنوان مربی اضافه کنید.', 409);
    }
    const filter = { studentId, coachId: coach._id };
    const existing = await this.links.findOne(filter).lean();
    if (existing?.status === 'active') throw new AppException('ALREADY_LINKED', 'این مربی از قبل در فهرست مربیان شماست.', 409);
    if (existing) {
      // The coach had invited this student: adding them by code is the same consent as accepting.
      await this.links.updateOne({ ...filter, status: 'invited' }, { $set: { status: 'active', activatedAt: new Date() } });
    } else {
      try {
        await this.links.create({ ...filter, status: 'active', source: 'student', activatedAt: new Date() });
      } catch (e) {
        if (isDuplicate(e)) throw new AppException('ALREADY_LINKED', 'این مربی از قبل در فهرست مربیان شماست.', 409);
        throw e;
      }
    }
    await this.emit(existing ? 'coach_invite_accepted' : 'student_added_coach', studentId, coach._id);
    return coach._id;
  }

  async invitesOf(studentId: Id) {
    const list = await this.links.find({ studentId: oid(studentId), status: 'invited' }).sort({ createdAt: 1, _id: 1 }).lean();
    return list.map((l) => ({ coachId: l.coachId, at: l.createdAt }));
  }

  /** Accept → active; decline → the invitation is deleted. Only a pending invitation can be answered. */
  async answerInvite(studentId: Types.ObjectId, coachId: string, accept: boolean) {
    if (!isValidObjectId(coachId)) throw inviteNotFound();
    const filter = { studentId, coachId: oid(coachId), status: 'invited' as const };
    if (accept) {
      const res = await this.links.updateOne(filter, { $set: { status: 'active', activatedAt: new Date() } });
      if (!res.matchedCount) throw inviteNotFound();
      await this.emit('coach_invite_accepted', studentId, oid(coachId));
    } else {
      const res = await this.links.deleteOne(filter);
      // The student said no: this coach may not invite them again for 30 days (no invitation spam).
      if (res.deletedCount) await this.redis.set(`coach-invite-declined:${filter.coachId}:${filter.studentId}`, '1', 'EX', 30 * 86_400);
      if (!res.deletedCount) throw inviteNotFound();
    }
  }

  // ---------- coach ----------

  /** The coach's link with a student, if any. */
  linkOf(coachId: Id, studentId: Id) {
    return this.links.findOne({ coachId: oid(coachId), studentId: oid(studentId) }).lean();
  }

  /** Invitation to an existing student account; false when a link for the pair appeared concurrently. */
  async invite(coachId: Types.ObjectId, studentId: Types.ObjectId): Promise<boolean> {
    try {
      await this.links.create({ studentId, coachId, status: 'invited', source: 'coach', invitedBy: coachId });
    } catch (e) {
      if (isDuplicate(e)) return false;
      throw e;
    }
    await this.emit('coach_invited_student', studentId, coachId);
    return true;
  }

  /**
   * «حذف از شاگردان»: deletes the active link and takes the student out of THIS coach's classes and programs.
   * Tuition records, attendance history, progress and badges stay (they are history, and other coaches may use them).
   */
  async remove(coachId: Types.ObjectId, studentId: string) {
    if (!isValidObjectId(studentId)) throw studentNotFound();
    const sid = oid(studentId);
    const res = await this.links.deleteOne({ coachId, studentId: sid, status: 'active' });
    if (!res.deletedCount) throw studentNotFound();
    await Promise.all([
      this.classes.updateMany({ coachId, studentIds: sid }, { $pull: { studentIds: sid } }),
      this.programs.updateMany({ coachId, studentIds: sid }, { $pull: { studentIds: sid } }),
    ]);
  }

  private async emit(kind: CoachLinkChangedEvent['kind'], studentId: Types.ObjectId, coachId: Types.ObjectId) {
    const [student, coach] = await Promise.all([this.roster.person(studentId, 'student'), this.roster.person(coachId, 'coach')]);
    const e: CoachLinkChangedEvent = { kind, studentId: String(studentId), studentName: student.name, coachId: String(coachId), coachName: coach.name };
    this.events.emit(DomainEvents.CoachLinkChanged, e);
  }
}
