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
import { CoachLinksService } from './coach-links.service.js';

/**
 * «افزودن هنرجو» attempts per coach per day, successful or not. It caps the SMS a coach account can send, and because
 * refusals say whether a number has an account, it also keeps the endpoint from being an unlimited existence check.
 */
export const COACH_ADD_STUDENT_DAILY_LIMIT = 50;

const alreadyInvited = () =>
  new AppException('ALREADY_INVITED', 'برای این هنرجو قبلاً دعوت فرستاده‌اید؛ پس از پذیرش، در شاگردان شما نمایش داده می‌شود.', 409);

/**
 * A coach adds one of their own students by creating a NEW, password-less account linked to them and approved at once
 * (the coach is a verified professional; the student signs in with a one-time code sent to that number).
 * An existing account is never changed by a coach — not even to add a role — because its owner has not agreed and an
 * admin may have rejected them before. An approved student gets an invitation they may accept; anyone else is told to
 * apply with the coach code.
 */
@Injectable()
export class CoachStudentsService {
  constructor(
    @InjectModel(Application.name) private readonly applications: Model<Application>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly users: UsersService,
    private readonly roster: RosterService,
    private readonly coachLinks: CoachLinksService,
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
    if (existing) return this.inviteExisting(coach._id, existing);
    let user;
    try {
      user = await this.users.create({ mobile: input.mobile, firstName: input.firstName, lastName: input.lastName });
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
    await this.coachLinks.activate(user._id, coach._id, 'coach');

    const coachName = (await this.roster.person(coach._id, 'coach')).name;
    await this.sms.enqueue([
      {
        mobile: input.mobile,
        text: `سکو: ${coachName} شما را به‌عنوان هنرجو در سِکو ثبت کرد. برای ورود به ${env().WEB_ORIGIN}/login بروید و «ورود با رمز یکبار مصرف» را بزنید.`,
      },
    ]);
    return { id: String(user._id), name, created: true };
  }

  /**
   * An existing account: an approved student gets an INVITATION (the link stays `invited`, granting nothing, until
   * they accept); anyone else must apply with the coach code. The account itself — its roles — is never changed.
   */
  private async inviteExisting(coachId: Types.ObjectId, user: { _id: Types.ObjectId; roles: { role: string; status: string }[] }) {
    const link = await this.coachLinks.linkOf(coachId, user._id);
    if (link?.status === 'invited') throw alreadyInvited();
    if (!link && user.roles.some((r) => r.role === 'student' && r.status === 'approved')) {
      if (!(await this.coachLinks.invite(coachId, user._id))) throw await this.existingAccount(coachId, user._id);
      return { id: String(user._id), name: (await this.roster.person(user._id, 'student')).name, invited: true };
    }
    throw await this.existingAccount(coachId, user._id);
  }

  /** The refusal for a number that already has an account: already this coach's student, or «apply with my code». */
  private async existingAccount(coachId: Types.ObjectId, userId: Types.ObjectId): Promise<AppException> {
    const link = await this.coachLinks.linkOf(coachId, userId);
    if (link?.status === 'active') return new AppException('ALREADY_YOUR_STUDENT', 'این هنرجو از قبل در فهرست شاگردان شماست.', 409);
    if (link) return alreadyInvited();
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
