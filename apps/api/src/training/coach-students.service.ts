import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomInt } from 'node:crypto';
import { type Model, Types } from 'mongoose';
import { Redis } from 'ioredis';
import { normalizePersianText, toPersianDigits, type CoachAddStudentInput } from '@seko/shared';
import { Application } from '../registrations/application.schema.js';
import { User } from '../users/user.schema.js';
import { UsersService } from '../users/users.service.js';
import { REDIS } from '../common/redis.module.js';
import { AppException } from '../common/errors.js';
import { rateLimitWait, tooManyRequests } from '../common/rate-limit.js';
import { SmsQueue } from '../sms/sms.queue.js';
import { env } from '../config/env.js';
import { RosterService } from './roster.service.js';

/**
 * «افزودن هنرجو» attempts per coach per day, successful or not. It caps the SMS a coach account can send, and because
 * refusals say whether a number has an account, it also keeps the endpoint from being an unlimited existence check.
 */
export const COACH_ADD_STUDENT_DAILY_LIMIT = 50;

/**
 * A coach adds one of their own students by creating a NEW, password-less account linked to them and approved at once
 * (the coach is a verified professional; the student signs in with a one-time code sent to that number).
 * An existing account is never changed by a coach — not even to add a role — because its owner has not agreed and an
 * admin may have rejected them before; the coach is told to ask that person to apply with the coach code instead.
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
    if (await rateLimitWait(this.redis, `coach-add-student:${coach._id}`, COACH_ADD_STUDENT_DAILY_LIMIT, 86_400)) {
      throw tooManyRequests();
    }
    const existing = await this.users.findByMobile(input.mobile);
    if (existing) throw await this.existingAccount(coach._id, existing._id);
    // One person = one account: a national id bound to another account is refused (after the rate limit above).
    const held = await this.users.nationalIdHeldElsewhere(input.nationalId);
    if (held) throw held;
    let user;
    try {
      user = await this.users.create({
        mobile: input.mobile,
        firstName: input.firstName,
        lastName: input.lastName,
        nationalId: input.nationalId,
        identityVerified: false,
      });
    } catch (e) {
      // Someone created this number in the meantime (another coach, or the person signing up): the unique mobile wins.
      if (e instanceof AppException && e.code === 'MOBILE_TAKEN') {
        const now = await this.users.findByMobile(input.mobile);
        if (now) throw await this.existingAccount(coach._id, now._id);
      }
      throw e;
    }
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
    await this.users.addOrUpdateRole(user._id, { role: 'student', status: 'approved', applicationId: app._id });
    await this.userModel.updateOne({ _id: user._id }, { $set: { activeRole: 'student' } });

    const coachName = (await this.roster.person(coach._id, 'coach')).name;
    await this.sms.enqueue([
      {
        mobile: input.mobile,
        text: `سکو: ${coachName} شما را به‌عنوان هنرجو در سِکو ثبت کرد. برای ورود به ${env().WEB_ORIGIN}/login بروید و «ورود با رمز یکبار مصرف» را بزنید.`,
      },
    ]);
    return { id: String(user._id), name, created: true };
  }

  /** The refusal for a number that already has an account: already this coach's student, or «apply with my code». */
  private async existingAccount(coachId: Types.ObjectId, userId: Types.ObjectId): Promise<AppException> {
    const mine = await this.applications.exists({ userId, role: 'student', status: 'approved', 'data.coachUserId': coachId });
    if (mine) return new AppException('ALREADY_YOUR_STUDENT', 'این هنرجو از قبل در فهرست شاگردان شماست.', 409);
    const code = toPersianDigits((await this.roster.coachCode(coachId)) ?? '');
    return new AppException(
      'HAS_ACCOUNT',
      `این شماره در سِکو حساب دارد. از هنرجو بخواهید از بخش «ثبت‌نام» نقش هنرجو را با کد مربی شما (${code}) درخواست کند.`,
      409,
    );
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
