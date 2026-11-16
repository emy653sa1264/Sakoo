import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomInt } from 'node:crypto';
import { type Model, Types } from 'mongoose';
import { Redis } from 'ioredis';
import { normalizePersianText, type CoachAddStudentInput } from '@seko/shared';
import { Application } from '../registrations/application.schema.js';
import { User } from '../users/user.schema.js';
import { UsersService } from '../users/users.service.js';
import { REDIS } from '../common/redis.module.js';
import { AppException } from '../common/errors.js';
import { rateLimitWait, tooManyRequests } from '../common/rate-limit.js';
import { SmsQueue } from '../sms/sms.queue.js';
import { env } from '../config/env.js';
import { RosterService } from './roster.service.js';

/** Students a coach may add per day: each one sends an SMS, so this caps what a coach account can send. */
export const COACH_ADD_STUDENT_DAILY_LIMIT = 30;

/**
 * A coach adds one of their own students. The coach is a verified professional and the record only links the student
 * to them, so it is approved at once (no admin review). New numbers get a password-less account and sign in with a
 * one-time code; an existing account (e.g. a parent) gains the student role. Anyone already a student is refused.
 */
@Injectable()
export class CoachStudentsService {
  constructor(
    @InjectModel(Application.name) private readonly applications: Model<Application>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly users: UsersService,
    private readonly roster: RosterService,
    private readonly sms: SmsQueue,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async add(coach: { _id: Types.ObjectId; mobile: string }, input: CoachAddStudentInput) {
    if (input.mobile === coach.mobile) {
      throw new AppException('CANNOT_ADD_SELF', 'نمی‌توانید شمارهٔ خودتان را به‌عنوان هنرجو ثبت کنید.', 409);
    }
    let user = await this.users.findByMobile(input.mobile);
    if (user) {
      const app = await this.applications
        .findOne({ userId: user._id, role: 'student', status: { $in: ['approved', 'pending', 'correction_required'] } })
        .lean();
      const mine = app?.status === 'approved' && String((app.data as { coachUserId?: unknown }).coachUserId) === String(coach._id);
      if (mine) throw new AppException('ALREADY_YOUR_STUDENT', 'این هنرجو از قبل در فهرست شاگردان شماست.', 409);
      if (app || user.roles.some((r) => r.role === 'student' && r.status !== 'rejected')) {
        throw new AppException('STUDENT_ALREADY_REGISTERED', 'این شماره قبلاً به‌عنوان هنرجو ثبت شده است.', 409);
      }
    }
    // Counted only for requests that would create a student (and send an SMS).
    if (await rateLimitWait(this.redis, `coach-add-student:${coach._id}`, COACH_ADD_STUDENT_DAILY_LIMIT, 86_400)) {
      throw tooManyRequests();
    }

    const created = !user;
    if (!user) user = await this.users.create({ mobile: input.mobile, firstName: input.firstName, lastName: input.lastName });
    const now = new Date();
    const name = `${input.firstName} ${input.lastName}`;
    const app = await this.createApplication({
      userId: user._id,
      role: 'student',
      status: 'approved',
      open: false,
      data: {
        firstName: input.firstName,
        lastName: input.lastName,
        nationalId: input.nationalId,
        coachCode: (await this.roster.coachCode(coach._id)) ?? '',
        coachUserId: coach._id,
        addedByCoach: true,
      } as unknown as Application['data'],
      searchName: normalizePersianText(name),
      items: [],
      history: [{ status: 'approved', at: now, by: coach._id, note: 'ثبت توسط مربی' }],
      submittedAt: now,
      decidedAt: now,
      decidedBy: coach._id,
    });
    await this.users.addOrUpdateRole(
      user._id,
      { role: 'student', status: 'approved', applicationId: app._id },
      created ? {} : { firstName: user.firstName || input.firstName, lastName: user.lastName || input.lastName },
    );
    if (created) await this.userModel.updateOne({ _id: user._id }, { $set: { activeRole: 'student' } });

    const coachName = (await this.roster.person(coach._id, 'coach')).name;
    await this.sms.enqueue([
      {
        mobile: input.mobile,
        text: `سکو: ${coachName} شما را به‌عنوان هنرجو در سِکو ثبت کرد. برای ورود به ${env().WEB_ORIGIN}/login بروید و «ورود با رمز یکبار مصرف» را بزنید.`,
      },
    ]);
    return { id: String(user._id), name, created };
  }

  private async createApplication(doc: Partial<Application>) {
    for (let i = 0; i < 10; i++) {
      try {
        return await this.applications.create({ ...doc, trackingCode: String(randomInt(10000, 100000)) });
      } catch (e) {
        const err = e as { code?: number; keyPattern?: Record<string, unknown> };
        if (err.code !== 11000 || !err.keyPattern?.trackingCode) throw e;
      }
    }
    throw new AppException('INTERNAL_ERROR', 'ثبت هنرجو ممکن نشد. دوباره تلاش کنید.', 500);
  }
}
