import { Body, Controller, Get, Global, HttpCode, Injectable, Module, Param, Patch, Post } from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type Connection, type HydratedDocument, type Model, Types, isValidObjectId } from 'mongoose';
import { BirthDateInput, ConsentDecision, isMinor, toPersianDigits, type ConsentKind, type ConsentRequestDto, type ConsentStatus, type MyConsentDto } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { NotificationsService } from '../notifications/notifications.service.js';

/** One thing a child asked a parent to approve. */
@Schema({ collection: 'consent_requests', timestamps: true })
export class ConsentRequest {
  @Prop({ type: Types.ObjectId, required: true }) childId: Types.ObjectId;
  /** What exactly is approved, price included: a changed price or basket needs a new approval. */
  @Prop({ required: true }) key: string;
  @Prop({ required: true, type: String }) kind: ConsentKind;
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) amount: number;
  @Prop({ required: true }) link: string;
  @Prop({ required: true, type: String }) status: ConsentStatus;
  @Prop({ required: true }) askedAt: Date;
  @Prop({ type: Types.ObjectId }) decidedBy?: Types.ObjectId;
  @Prop() decidedAt?: Date;
}
const ConsentRequestSchema = SchemaFactory.createForClass(ConsentRequest);
ConsentRequestSchema.index({ childId: 1, key: 1 }, { unique: true });

export interface ConsentItem {
  kind: ConsentKind;
  key: string;
  title: string;
  amount: number;
  /** Web path where the child tries again once approved. */
  link: string;
  /** The same thing can be bought again (a basket, a slot): each approval is good for one purchase. */
  once?: boolean;
}

/** An approval not used within this time lapses. */
const VALID_MS = 7 * 86_400_000;
/** A refused request can be asked again only after this. */
const REASK_MS = 86_400_000;
const ADULT_ROLES = ['parent', 'coach', 'club_manager', 'legal_entity', 'seller', 'super_admin'];
const isDup = (e: unknown) => (e as { code?: number } | null)?.code === 11000;
const notFound = () => new AppException('CONSENT_NOT_FOUND', 'درخواست پیدا نشد.', 404);

const toDto = (r: HydratedDocument<ConsentRequest>): ConsentRequestDto => ({
  id: r.id as string,
  kind: r.kind,
  title: r.title,
  amount: r.amount,
  status: r.status === 'approved' && r.decidedAt!.getTime() < Date.now() - VALID_MS ? 'used' : r.status,
  link: r.link,
  askedAt: r.askedAt.toISOString(),
  ...(r.decidedAt ? { decidedAt: r.decidedAt.toISOString() } : {}),
});

/** true / false by birth date; a student whose birth date is unknown is `undefined`; other roles are verified adults. */
export function minorState(user: Pick<UserDocument, 'birthDate' | 'roles'>): boolean | undefined {
  if (user.birthDate) return isMinor(user.birthDate);
  const adult = user.roles.some((r) => r.status === 'approved' && ADULT_ROLES.includes(r.role));
  return !adult && user.roles.some((r) => r.role === 'student') ? undefined : false;
}

/** Everything an under-18 pays for, books or enters goes through `guard`: without a parent's approval it does not run. */
@Injectable()
export class ConsentService {
  constructor(
    @InjectModel(ConsentRequest.name) private readonly requests: Model<ConsentRequest>,
    @InjectConnection() private readonly connection: Connection,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  private async parentsOf(childId: Types.ObjectId): Promise<Types.ObjectId[]> {
    return (await this.connection.collection('parent_links').find({ studentId: childId }).toArray()).map((l) => l.parentId as Types.ObjectId);
  }

  async guard<T>(user: UserDocument, item: ConsentItem, run: () => Promise<T>): Promise<T> {
    const minor = minorState(user);
    if (minor === undefined) throw new AppException('BIRTH_DATE_REQUIRED', 'ابتدا تاریخ تولد خود را در پروفایل ثبت کنید.', 403);
    if (!minor) return run();
    const spent = await this.claim(user, item);
    try {
      return await run();
    } catch (e) {
      // Nothing was bought: the approval is still good.
      if (spent) await this.requests.updateOne({ _id: spent, status: 'used' }, { $set: { status: 'approved' } });
      throw e;
    }
  }

  /** Uses a valid approval (returns its id when it was spent), or asks the parents and stops. */
  private async claim(user: UserDocument, item: ConsentItem): Promise<Types.ObjectId | null> {
    const key = { childId: user._id, key: `${item.kind}:${item.key}:${item.amount}` };
    const valid = { ...key, status: 'approved' as const, decidedAt: { $gt: new Date(Date.now() - VALID_MS) } };
    if (item.once) {
      const used = await this.requests.findOneAndUpdate(valid, { $set: { status: 'used' } });
      if (used) return used._id as Types.ObjectId;
    } else if (await this.requests.exists(valid)) return null;

    const parents = await this.parentsOf(user._id);
    if (!parents.length) {
      throw new AppException('GUARDIAN_REQUIRED', 'چون زیر ۱۸ سال هستید، ابتدا حساب پدر یا مادرتان را از بخش «اتصال والدین» وصل کنید.', 403);
    }
    const now = new Date();
    const old = await this.requests.findOne(key);
    if (old?.status === 'rejected' && old.decidedAt!.getTime() > now.getTime() - REASK_MS) {
      throw new AppException('GUARDIAN_REJECTED', 'پدر یا مادرتان این درخواست را رد کرده است. فردا می‌توانید دوباره درخواست دهید.', 403);
    }
    if (old?.status !== 'pending') {
      const { kind, title, amount, link } = item;
      const asked = await this.requests
        .updateOne({ ...key, status: { $ne: 'pending' } }, { $set: { kind, title, amount, link, status: 'pending', askedAt: now }, $unset: { decidedAt: 1, decidedBy: 1 } }, { upsert: true })
        .then(() => true)
        // A parallel request has just asked for the same thing.
        .catch((e: unknown) => {
          if (isDup(e)) return false;
          throw e;
        });
      if (asked) {
        this.notifications.notifyQuietly(parents, {
          type: 'consent_requested',
          title: `${user.firstName ?? 'فرزندتان'} اجازهٔ شما را می‌خواهد`,
          body: amount ? `${title} · ${toPersianDigits(amount.toLocaleString('en-US')).replace(/,/g, '٬')} تومان` : title,
          link: '/parent/consents',
          data: { studentId: user.id },
        });
      }
    }
    throw new AppException('GUARDIAN_APPROVAL_REQUIRED', 'درخواست شما برای پدر یا مادرتان فرستاده شد. پس از تأیید، دوباره همین‌جا اقدام کنید.', 403);
  }

  async mine(user: UserDocument): Promise<MyConsentDto> {
    const minor = minorState(user);
    const [parents, rows] = await Promise.all([this.parentsOf(user._id), this.requests.find({ childId: user._id }).sort({ askedAt: -1 }).limit(20)]);
    return {
      ...(user.birthDate ? { birthDate: user.birthDate } : {}),
      minor: minor === true,
      needsBirthDate: minor === undefined,
      hasParent: parents.length > 0,
      requests: rows.map(toDto),
    };
  }

  /** Accounts from before birth dates were asked: entered once, and the parents hear about it. */
  async setMyBirthDate(user: UserDocument, birthDate: string): Promise<MyConsentDto> {
    const r = await this.connection.collection('users').updateOne({ _id: user._id, birthDate: { $exists: false } }, { $set: { birthDate } });
    if (!r.matchedCount) throw new AppException('BIRTH_DATE_LOCKED', 'تاریخ تولد قبلاً ثبت شده است. برای اصلاح با پشتیبانی تماس بگیرید.', 409);
    user.birthDate = birthDate;
    this.notifications.notifyQuietly(await this.parentsOf(user._id), {
      type: 'consent_decided',
      title: `${user.firstName ?? 'فرزندتان'} تاریخ تولدش را ثبت کرد`,
      body: isMinor(birthDate) ? 'خریدها و ثبت‌نام‌های او با تأیید شما انجام می‌شود.' : 'سن ثبت‌شده ۱۸ سال یا بیشتر است. اگر درست نیست، به پشتیبانی خبر دهید.',
      link: '/parent/consents',
      data: { studentId: user.id },
    });
    return this.mine(user);
  }

  async setBirthDate(admin: UserDocument, userId: string, birthDate: string) {
    const _id = isValidObjectId(userId) ? new Types.ObjectId(userId) : null;
    const before = _id && (await this.connection.collection('users').findOneAndUpdate({ _id }, { $set: { birthDate } }));
    if (!before) throw new AppException('USER_NOT_FOUND', 'کاربر یافت نشد.', 404);
    await this.audit.record({ actorId: admin.id as string, actorRole: 'super_admin', action: 'user.birth_date', entity: 'user', entityId: userId, changes: { birthDate: { before: (before as { birthDate?: string }).birthDate ?? null, after: birthDate } } });
    return { birthDate };
  }

  async forParent(parent: UserDocument): Promise<{ items: ConsentRequestDto[] }> {
    const ids = (await this.connection.collection('parent_links').find({ parentId: parent._id }).toArray()).map((l) => l.studentId as Types.ObjectId);
    const [pending, done, kids] = await Promise.all([
      this.requests.find({ childId: { $in: ids }, status: 'pending' }).sort({ askedAt: 1 }).limit(100),
      this.requests.find({ childId: { $in: ids }, status: { $ne: 'pending' } }).sort({ decidedAt: -1 }).limit(20),
      this.connection.collection('users').find({ _id: { $in: ids } }, { projection: { firstName: 1, lastName: 1 } }).toArray(),
    ]);
    const names = new Map(kids.map((k) => [String(k._id), [k.firstName, k.lastName].filter(Boolean).join(' ')]));
    return { items: [...pending, ...done].map((r) => ({ ...toDto(r), child: { id: String(r.childId), name: names.get(String(r.childId)) ?? '' } })) };
  }

  async decide(parent: UserDocument, id: string, approve: boolean): Promise<ConsentRequestDto> {
    const r = isValidObjectId(id) ? await this.requests.findById(id) : null;
    if (!r || !(await this.connection.collection('parent_links').findOne({ parentId: parent._id, studentId: r.childId }))) throw notFound();
    const done = await this.requests.findOneAndUpdate(
      { _id: r._id, status: 'pending' },
      { $set: { status: approve ? 'approved' : 'rejected', decidedBy: parent._id, decidedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!done) throw new AppException('CONSENT_DECIDED', 'دربارهٔ این درخواست قبلاً تصمیم گرفته شده است.', 409);
    this.notifications.notifyQuietly([done.childId], {
      type: 'consent_decided',
      title: approve ? 'درخواست شما تأیید شد' : 'درخواست شما رد شد',
      body: approve ? `${done.title}: تا ۷ روز می‌توانید آن را کامل کنید.` : done.title,
      link: approve ? done.link : '/student',
    });
    return toDto(done);
  }
}

@Controller('consent')
export class ConsentController {
  constructor(private readonly consent: ConsentService) {}
  @Get('me') me(@CurrentUser() user: UserDocument) {
    return this.consent.mine(user);
  }
  @Post('birth-date') @HttpCode(200) birthDate(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.consent.setMyBirthDate(user, parse(BirthDateInput, body).birthDate);
  }
}

@Controller('parent/consents')
@Roles('parent')
export class ParentConsentController {
  constructor(private readonly consent: ConsentService) {}
  @Get() list(@CurrentUser() user: UserDocument) {
    return this.consent.forParent(user);
  }
  @Post(':id') @HttpCode(200) decide(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.consent.decide(user, id, parse(ConsentDecision, body).approve);
  }
}

@Controller('admin/users/:id/birth-date')
@Roles('super_admin')
export class AdminBirthDateController {
  constructor(private readonly consent: ConsentService) {}
  @Patch() set(@CurrentUser() admin: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.consent.setBirthDate(admin, id, parse(BirthDateInput, body).birthDate);
  }
}

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: ConsentRequest.name, schema: ConsentRequestSchema }]), NotificationsModule],
  providers: [ConsentService],
  controllers: [ConsentController, ParentConsentController, AdminBirthDateController],
  exports: [ConsentService],
})
export class ConsentModule {}
