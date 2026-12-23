import { Body, Controller, Get, HttpCode, Injectable, Module, type OnModuleInit, Param, Patch, Post, Put, Res, StreamableFile } from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { Response } from 'express';
import { type HydratedDocument, type Model, Types, isValidObjectId } from 'mongoose';
import { CourseInput, CourseReview, type CourseDto, type CourseAudience, type CourseStatus, type CourseType } from '@seko/shared';
import { z } from 'zod';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { User, UserSchema, type UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';
import { ConsentService } from '../consent/consent.module.js';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { RevenueService } from '../revenue/revenue.module.js';
import { DomainEvents, type GameActivityEvent } from '../notifications/domain-events.js';
import { FilesModule } from '../files/files.controller.js';
import { FilesService } from '../files/files.service.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { WalletService } from '../wallet/wallet.service.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { PaymentsService } from '../payments/payments.service.js';
import type { PaymentDocument } from '../payments/payment.schema.js';

@Schema()
export class Lesson {
  _id: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ default: '' }) text: string;
  @Prop() videoFileId?: string;
}

@Schema({ collection: 'courses', timestamps: true })
export class Course {
  @Prop({ required: true, type: String }) type: CourseType;
  /** `parents`: a service of the parents section, sold to parents only and split by its own rule. */
  @Prop({ required: true, type: String, default: 'all' }) audience: CourseAudience;
  /** The teaching coach (earns the share). */
  @Prop({ type: Types.ObjectId, required: true, index: true }) coachId: Types.ObjectId;
  @Prop({ required: true }) title: string;
  @Prop({ default: '' }) description: string;
  @Prop({ required: true, min: 0 }) price: number;
  @Prop({ required: true, type: String, index: true }) status: CourseStatus;
  @Prop({ default: '' }) rejectReason: string;
  @Prop({ type: [SchemaFactory.createForClass(Lesson)], default: [] }) lessons: Lesson[];
}
export type CourseDocument = HydratedDocument<Course>;
const CourseSchema = SchemaFactory.createForClass(Course);

@Schema({ collection: 'course_enrollments', timestamps: true })
export class CourseEnrollment {
  @Prop({ type: Types.ObjectId, required: true }) courseId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true }) userId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true }) coachId: Types.ObjectId;
  @Prop({ default: false }) paid: boolean;
  /** Fixed at payment time. */
  @Prop({ default: 0 }) price: number;
  @Prop({ default: 0 }) coachAmount: number;
  @Prop({ type: Types.ObjectId }) paymentId?: Types.ObjectId;
  @Prop() paidAt?: Date;
  @Prop({ type: [String], default: [] }) done: string[];
  /** When each lesson was first finished (leagues count lessons by date). */
  @Prop({ type: [Date], default: [] }) doneAt: Date[];
}
type EnrollmentDocument = HydratedDocument<CourseEnrollment>;
const CourseEnrollmentSchema = SchemaFactory.createForClass(CourseEnrollment);
CourseEnrollmentSchema.index({ courseId: 1, userId: 1 }, { unique: true });

const notFound = () => new AppException('NOT_FOUND', 'دوره پیدا نشد.', 404);
const isAdmin = (u: UserDocument) => u.roles.some((r) => r.role === 'super_admin' && r.status === 'approved');
const isParent = (u: UserDocument) => u.roles.some((r) => r.role === 'parent' && r.status === 'approved');
const PayInput = z.object({ payWith: z.enum(['wallet', 'gateway']) }).strict();

/** Which revenue rule a course sells under. */
const serviceOf = (c: Course) => (c.audience === 'parents' ? 'parents' : c.type === 'platform' ? 'platformCourse' : 'coachCourse');

@Injectable()
export class CoursesService implements OnModuleInit {
  constructor(
    @InjectModel(Course.name) private readonly courses: Model<Course>,
    @InjectModel(CourseEnrollment.name) private readonly enrollments: Model<CourseEnrollment>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly wallet: WalletService,
    private readonly payments: PaymentsService,
    private readonly revenue: RevenueService,
    private readonly events: EventEmitter2,
    private readonly files: FilesService,
    private readonly consent: ConsentService,
  ) {}

  onModuleInit() {
    this.payments.registerHandler('course', (p) => this.onPaymentPaid(p));
  }

  private async dtos(rows: CourseDocument[], user: UserDocument): Promise<CourseDto[]> {
    const [teachers, mine] = await Promise.all([
      this.users.find({ _id: { $in: rows.map((c) => c.coachId) } }).select({ firstName: 1, lastName: 1, mobile: 1 }).lean(),
      this.enrollments.find({ userId: user._id, paid: true, courseId: { $in: rows.map((c) => c._id) } }).lean(),
    ]);
    const admin = isAdmin(user);
    return rows.map((c) => {
      const t = teachers.find((x) => x._id.equals(c.coachId));
      const e = mine.find((x) => x.courseId.equals(c._id));
      const manages = admin || c.coachId.equals(user._id);
      const canView = manages || !!e;
      return {
        id: c.id as string,
        type: c.type,
        audience: c.audience,
        title: c.title,
        description: c.description,
        price: c.price,
        status: c.status,
        rejectReason: manages ? c.rejectReason : '',
        teacherName: [t?.firstName, t?.lastName].filter(Boolean).join(' '),
        ...(admin ? { teacherMobile: t?.mobile } : {}),
        lessonCount: c.lessons.length,
        enrolled: !!e,
        canView,
        lessons: c.lessons.map((l) => ({
          id: String(l._id),
          title: l.title,
          hasVideo: !!l.videoFileId,
          done: !!e?.done.includes(String(l._id)),
          ...(canView ? { text: l.text, videoFileId: l.videoFileId } : {}),
        })),
      };
    });
  }

  private async dto(c: CourseDocument, user: UserDocument) {
    return (await this.dtos([c], user))[0]!;
  }

  private async find(id: string) {
    const c = isValidObjectId(id) ? await this.courses.findById(id) : null;
    if (!c) throw notFound();
    return c;
  }

  /** Published courses, or any the user manages or bought. */
  private async visible(user: UserDocument, id: string) {
    const c = await this.find(id);
    if (isAdmin(user) || c.coachId.equals(user._id) || (c.status === 'published' && (c.audience !== 'parents' || isParent(user)))) return c;
    if (await this.enrollments.exists({ courseId: c._id, userId: user._id, paid: true })) return c;
    throw notFound();
  }

  async list(user: UserDocument) {
    const bought = await this.enrollments.find({ userId: user._id, paid: true }).distinct('courseId');
    const rows = await this.courses.find({ $or: [{ status: 'published', ...(isParent(user) ? {} : { audience: { $ne: 'parents' } }) }, { _id: { $in: bought } }] }).sort({ createdAt: -1 }).limit(200);
    return { items: await this.dtos(rows, user) };
  }

  async one(user: UserDocument, id: string) {
    return this.dto(await this.visible(user, id), user);
  }

  async managed(user: UserDocument, filter: { coachId?: Types.ObjectId }) {
    return { items: await this.dtos(await this.courses.find(filter).sort({ createdAt: -1 }).limit(300), user) };
  }

  private async lessonsOf(user: UserDocument, input: z.output<typeof CourseInput>, existing: Lesson[]) {
    const kept = new Set(existing.map((l) => l.videoFileId));
    const fresh = input.lessons.map((l) => l.videoFileId).filter((v): v is string => !!v && !kept.has(v));
    if (fresh.length) {
      await this.files.assertOwned(fresh, user._id);
      if ((await this.files.findMany(fresh)).some((f) => f.kind !== 'video')) throw new AppException('UNSUPPORTED_FILE', 'فایل درس باید ویدئو باشد.', 415);
    }
    // Lesson ids survive edits so buyers keep their progress.
    return input.lessons.map(({ id, ...l }) => ({ ...l, _id: existing.find((x) => String(x._id) === id)?._id ?? new Types.ObjectId() }));
  }

  private async teacher(mobile: string | undefined) {
    const u = mobile ? await this.users.findOne({ mobile, roles: { $elemMatch: { role: 'coach', status: 'approved' } } }) : null;
    if (!u) throw new AppException('TEACHER_NOT_FOUND', 'مربی تأییدشده‌ای با این شماره پیدا نشد.', 400);
    return u._id;
  }

  /** Admin saves publish at once; a coach's course (new or edited) waits for approval. */
  async save(user: UserDocument, input: z.output<typeof CourseInput>, asAdmin: boolean, id?: string) {
    const c = id ? await this.find(id) : null;
    if (c && !asAdmin && !c.coachId.equals(user._id)) throw notFound();
    if (c && !asAdmin && c.type === 'platform') throw new AppException('FORBIDDEN', 'دورهٔ سکو فقط توسط مدیر ویرایش می‌شود.', 403);
    const type: CourseType = c?.type ?? (asAdmin ? 'platform' : 'coach');
    const coachId = !asAdmin ? user._id : type === 'platform' ? await this.teacher(input.teacherMobile) : c!.coachId;
    const data = {
      title: input.title,
      description: input.description,
      price: input.price,
      audience: input.audience,
      lessons: await this.lessonsOf(user, input, c?.lessons ?? []),
      type,
      coachId,
      status: (asAdmin ? 'published' : 'pending') as CourseStatus,
      rejectReason: '',
    };
    const saved = c ? await c.set(data).save() : await this.courses.create(data);
    return this.dto(saved, user);
  }

  async review(user: UserDocument, id: string, input: z.output<typeof CourseReview>) {
    const c = await this.find(id);
    c.status = input.status;
    c.rejectReason = input.status === 'rejected' ? input.reason : '';
    return this.dto(await c.save(), user);
  }

  async buy(user: UserDocument, id: string, payWith: 'wallet' | 'gateway') {
    const c = await this.visible(user, id);
    const key = { courseId: c._id, userId: user._id };
    const old = await this.enrollments.findOne(key);
    if (old?.paid) {
      await this.payTeacher(old, c);
      return { course: await this.dto(c, user) };
    }
    if (c.status !== 'published') throw new AppException('COURSE_CLOSED', 'این دوره در حال فروش نیست.', 409);
    if (c.coachId.equals(user._id)) throw new AppException('OWN_COURSE', 'این دورهٔ خود شماست.', 409);
    await this.enrollments.updateOne(key, { $setOnInsert: { coachId: c.coachId, paid: false } }, { upsert: true });
    const e = (await this.enrollments.findOne(key))!;
    if (c.price > 0) {
      const item = { kind: 'course' as const, key: c.id as string, title: `خرید دورهٔ «${c.title}»`, amount: c.price, link: `/courses/${c.id}` };
      return this.consent.guard(user, item, () => this.charge(user, c, e, payWith));
    }
    return this.charge(user, c, e, payWith);
  }

  private async charge(user: UserDocument, c: CourseDocument, e: EnrollmentDocument, payWith: 'wallet' | 'gateway') {
    if (payWith === 'gateway' && c.price > 0) {
      const { redirectUrl } = await this.payments.start(user, { purpose: 'course', amount: c.price, refId: e.id, description: `خرید دورهٔ «${c.title}»` });
      return { course: await this.dto(c, user), redirectUrl };
    }
    let paidAmount = 0;
    if (c.price > 0) {
      const entry = await this.wallet.debit(user._id, c.price, {
        kind: 'course_fee',
        description: `خرید دورهٔ «${c.title}»`,
        idempotencyKey: `course:${e.id}:pay`,
        ref: { type: 'course_enrollment', id: e.id },
      });
      paidAmount = Math.abs(entry.amount);
    }
    const paid = await this.markPaid(e, c, paidAmount);
    // A gateway payment of the same course landed first: the wallet money goes back.
    if (paidAmount && paid.paymentId) {
      await this.wallet.credit(user._id, paidAmount, {
        kind: 'refund',
        description: `بازگشت وجه پرداخت تکراری دورهٔ «${c.title}»`,
        idempotencyKey: `course:${e.id}:revert`,
        ref: { type: 'course_enrollment', id: e.id },
      });
    }
    return { course: await this.dto(c, user) };
  }

  /** unpaid → paid with the split fixed; one winner under concurrency. */
  private async markPaid(e: EnrollmentDocument, c: CourseDocument, price: number, paymentId?: Types.ObjectId) {
    const { coach } = await this.revenue.split(serviceOf(c), price);
    await this.enrollments.updateOne(
      { _id: e._id, paid: false },
      { $set: { paid: true, price, coachId: c.coachId, coachAmount: coach, paidAt: new Date(), ...(paymentId ? { paymentId } : {}) } },
    );
    const paid = (await this.enrollments.findById(e._id))!;
    await this.payTeacher(paid, c);
    return paid;
  }

  private async payTeacher(e: EnrollmentDocument, c: CourseDocument) {
    if (e.coachAmount) await this.creditTeacher(e, c.title);
    await this.revenue.record({ service: serviceOf(c), ref: { type: 'course_enrollment', id: e.id }, gross: e.price, coach: e.coachAmount });
  }

  private async creditTeacher(e: EnrollmentDocument, title: string) {
    await this.wallet.credit(e.coachId, e.coachAmount, {
      kind: 'course_earning',
      description: `درآمد فروش دورهٔ «${title}»`,
      idempotencyKey: `course:${e.id}:coach`,
      ref: { type: 'course_enrollment', id: e.id },
    });
  }

  async onPaymentPaid(payment: PaymentDocument) {
    const e = payment.refId && isValidObjectId(payment.refId) ? await this.enrollments.findById(payment.refId) : null;
    const c = e ? await this.courses.findById(e.courseId) : null;
    if (!e || !c) return;
    const paid = await this.markPaid(e, c, payment.amount, payment._id);
    if (paid.paymentId?.equals(payment._id)) return;
    // Already bought another way: the money goes back to the wallet.
    await this.wallet.credit(payment.userId, payment.amount, {
      kind: 'refund',
      description: `بازگشت وجه پرداخت تکراری دورهٔ «${c.title}»`,
      idempotencyKey: `payment-refund:${payment.id}`,
      ref: { type: 'course_enrollment', id: e.id },
    });
  }

  async complete(user: UserDocument, id: string, lessonId: string) {
    const c = await this.find(id);
    if (!c.lessons.some((l) => String(l._id) === lessonId)) throw notFound();
    const mine = { courseId: c._id, userId: user._id, paid: true };
    const first = await this.enrollments.updateOne({ ...mine, done: { $ne: lessonId } }, { $push: { done: lessonId, doneAt: new Date() } });
    if (first.modifiedCount) this.events.emit(DomainEvents.GameActivity, { userId: user.id, kind: 'lesson', ref: `${c.id}:${lessonId}` } satisfies GameActivityEvent);
    if (!(await this.enrollments.exists(mine))) throw new AppException('NOT_ENROLLED', 'ابتدا دوره را بخرید.', 409);
    return this.dto(c, user);
  }

  /** A lesson video, for buyers, the teacher and the admin only. */
  async video(user: UserDocument, id: string, lessonId: string) {
    const c = await this.visible(user, id);
    if (!(await this.dto(c, user)).canView) throw new AppException('NOT_ENROLLED', 'ابتدا دوره را بخرید.', 403);
    const lesson = c.lessons.find((l) => String(l._id) === lessonId);
    const [file] = lesson?.videoFileId ? await this.files.findMany([lesson.videoFileId]) : [];
    if (!file) throw notFound();
    return { mime: file.mime, body: await this.files.stream(file) };
  }
}

@Controller('courses')
export class CoursesController {
  constructor(private readonly service: CoursesService) {}

  @Get()
  list(@CurrentUser() user: UserDocument) {
    return this.service.list(user);
  }

  @Get(':id')
  one(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.service.one(user, id);
  }

  @Post(':id/buy')
  @HttpCode(200)
  buy(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.service.buy(user, id, parse(PayInput, body).payWith);
  }

  @Post(':id/lessons/:lessonId/done')
  @HttpCode(200)
  done(@CurrentUser() user: UserDocument, @Param('id') id: string, @Param('lessonId') lessonId: string) {
    return this.service.complete(user, id, lessonId);
  }

  @Get(':id/lessons/:lessonId/video')
  async video(@CurrentUser() user: UserDocument, @Param('id') id: string, @Param('lessonId') lessonId: string, @Res({ passthrough: true }) res: Response) {
    const v = await this.service.video(user, id, lessonId);
    res.setHeader('Content-Type', v.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(v.body);
  }
}

@Controller('coach/courses')
@Roles('coach')
export class CoachCoursesController {
  constructor(private readonly service: CoursesService) {}

  @Get()
  list(@CurrentUser() user: UserDocument) {
    return this.service.managed(user, { coachId: user._id });
  }

  @Post()
  create(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.service.save(user, parse(CourseInput, body), false);
  }

  @Put(':id')
  update(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.service.save(user, parse(CourseInput, body), false, id);
  }
}

@Controller('admin/courses')
@Roles('super_admin')
export class AdminCoursesController {
  constructor(private readonly service: CoursesService) {}

  @Get()
  list(@CurrentUser() user: UserDocument) {
    return this.service.managed(user, {});
  }

  @Post()
  create(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.service.save(user, parse(CourseInput, body), true);
  }

  @Put(':id')
  update(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.service.save(user, parse(CourseInput, body), true, id);
  }

  @Patch(':id')
  review(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.service.review(user, id, parse(CourseReview, body));
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Course.name, schema: CourseSchema },
      { name: CourseEnrollment.name, schema: CourseEnrollmentSchema },
      { name: User.name, schema: UserSchema },
    ]),
    FilesModule,
    WalletModule,
    PaymentsModule,
  ],
  providers: [CoursesService],
  controllers: [CoursesController, CoachCoursesController, AdminCoursesController],
})
export class CoursesModule {}
