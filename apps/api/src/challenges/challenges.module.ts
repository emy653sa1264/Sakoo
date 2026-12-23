import { Body, Controller, Get, HttpCode, Injectable, Module, Param, Patch, Post } from '@nestjs/common';
import { InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type HydratedDocument, type Model, Types, isValidObjectId } from 'mongoose';
import { ChallengeInput, ChallengePatch, type ChallengeDto } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';
import { ConsentService } from '../consent/consent.module.js';
import { addDays, tehranDate } from '../training/tehran.js';
import { DomainEvents, type GameActivityEvent } from '../notifications/domain-events.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { WalletService } from '../wallet/wallet.service.js';
import { CoachShareModule, CoachShareService } from '../coach-share/coach-share.module.js';

@Schema({ collection: 'challenges', timestamps: true })
export class Challenge {
  @Prop({ required: true }) title: string;
  @Prop({ default: '' }) description: string;
  @Prop({ required: true, min: 0 }) fee: number;
  @Prop({ required: true }) startDate: string;
  @Prop({ required: true }) endDate: string;
  @Prop({ required: true, min: 1 }) target: number;
  @Prop({ default: true }) active: boolean;
}
const ChallengeSchema = SchemaFactory.createForClass(Challenge);

@Schema({ collection: 'challenge_entries', timestamps: true })
export class ChallengeEntry {
  @Prop({ type: Types.ObjectId, required: true }) challengeId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true }) userId: Types.ObjectId;
  @Prop({ default: false }) paid: boolean;
  /** Tehran dates checked in. */
  @Prop({ type: [String], default: [] }) days: string[];
}
const ChallengeEntrySchema = SchemaFactory.createForClass(ChallengeEntry);
ChallengeEntrySchema.index({ challengeId: 1, userId: 1 }, { unique: true });

const toDto = (c: HydratedDocument<Challenge>, e?: ChallengeEntry | null): ChallengeDto => ({
  id: c.id as string,
  title: c.title,
  description: c.description,
  fee: c.fee,
  startDate: c.startDate,
  endDate: c.endDate,
  target: c.target,
  active: c.active,
  ...(e?.paid ? { entry: { days: e.days, completed: e.days.length >= c.target } } : {}),
});

@Injectable()
export class ChallengesService {
  constructor(
    @InjectModel(Challenge.name) private readonly challenges: Model<Challenge>,
    @InjectModel(ChallengeEntry.name) private readonly entries: Model<ChallengeEntry>,
    private readonly wallet: WalletService,
    private readonly events: EventEmitter2,
    private readonly shares: CoachShareService,
    private readonly consent: ConsentService,
  ) {}

  private async find(id: string) {
    const c = isValidObjectId(id) ? await this.challenges.findById(id) : null;
    if (!c) throw new AppException('NOT_FOUND', 'چالش پیدا نشد.', 404);
    return c;
  }

  /** Open challenges plus every one the user has joined. */
  async list(userId: Types.ObjectId) {
    const mine = await this.entries.find({ userId, paid: true }).lean();
    const rows = await this.challenges
      .find({ $or: [{ active: true, endDate: { $gte: tehranDate() } }, { _id: { $in: mine.map((e) => e.challengeId) } }] })
      .sort({ startDate: -1, _id: -1 })
      .limit(200);
    return { items: rows.map((c) => toDto(c, mine.find((e) => e.challengeId.equals(c._id)))) };
  }

  /** Wallet payment only. Safe to retry: one entry per user and an idempotent debit. */
  async join(user: UserDocument, id: string) {
    const c = await this.find(id);
    const key = { challengeId: c._id, userId: user._id };
    const joined = await this.entries.findOne(key);
    if (joined?.paid) return toDto(c, joined);
    const debitKey = `challenge:${c.id}:${user.id}`;
    // A payment whose join was interrupted is always completed, whatever happened to the challenge since.
    if (!(await this.wallet.hasEntry(debitKey))) {
      if (!c.active || c.endDate < tehranDate()) throw new AppException('CHALLENGE_CLOSED', 'ثبت‌نام این چالش بسته شده است.', 409);
      // Nobody pays for a challenge that can no longer be finished.
      const first = c.startDate > tehranDate() ? c.startDate : tehranDate();
      if (addDays(first, c.target - 1) > c.endDate) throw new AppException('CHALLENGE_TOO_LATE', 'روزهای باقی‌مانده برای رسیدن به هدف این چالش کافی نیست.', 409);
      if (c.fee > 0) {
        const title = `ثبت‌نام چالش «${c.title}»`;
        await this.consent.guard(user, { kind: 'challenge', key: c.id as string, title, amount: c.fee, link: '/challenges' }, () =>
          this.wallet.debit(user._id, c.fee, { kind: 'challenge_fee', description: title, idempotencyKey: debitKey, ref: { type: 'challenge', id: c.id } }),
        );
      }
    }
    // Only a paid join writes the entry, so a failed attempt can never undo a successful one.
    const join = () => this.entries.findOneAndUpdate(key, { $set: { paid: true }, $setOnInsert: { days: [] } }, { upsert: true, returnDocument: 'after' });
    const entry = await join().catch((e: { code?: number }) => {
      if (e?.code !== 11000) throw e;
      return join();
    });
    await this.shares.onFee('challenge', { payerId: user._id, refId: `${c.id}:${user.id}`, refType: 'challenge', title: `چالش ${c.title}`, amount: c.fee });
    return toDto(c, entry);
  }

  /** One check-in per Tehran day, inside the challenge dates. */
  async checkIn(user: UserDocument, id: string) {
    const c = await this.find(id);
    const today = tehranDate();
    if (today < c.startDate || today > c.endDate) throw new AppException('CHALLENGE_NOT_RUNNING', 'چالش امروز فعال نیست.', 409);
    const entry = await this.entries.findOneAndUpdate({ challengeId: c._id, userId: user._id, paid: true }, { $addToSet: { days: today } }, { returnDocument: 'after' });
    if (!entry) throw new AppException('NOT_JOINED', 'ابتدا در چالش ثبت‌نام کنید.', 409);
    this.events.emit(DomainEvents.GameActivity, { userId: user.id, kind: 'checkin', ref: `${c.id}:${today}` } satisfies GameActivityEvent);
    return toDto(c, entry);
  }

  async adminList() {
    return { items: (await this.challenges.find().sort({ createdAt: -1 }).limit(200)).map((c) => toDto(c)) };
  }

  async create(input: ChallengeInput) {
    return toDto(await this.challenges.create(input));
  }

  async setActive(id: string, active: boolean) {
    const c = await this.find(id);
    c.active = active;
    return toDto(await c.save());
  }
}

@Controller('challenges')
export class ChallengesController {
  constructor(private readonly service: ChallengesService) {}

  @Get()
  list(@CurrentUser() user: UserDocument) {
    return this.service.list(user._id);
  }

  @Post(':id/join')
  @HttpCode(200)
  join(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.service.join(user, id);
  }

  @Post(':id/check-in')
  @HttpCode(200)
  checkIn(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.service.checkIn(user, id);
  }
}

@Controller('admin/challenges')
@Roles('super_admin')
export class AdminChallengesController {
  constructor(private readonly service: ChallengesService) {}

  @Get()
  list() {
    return this.service.adminList();
  }

  @Post()
  create(@Body() body: unknown) {
    return this.service.create(parse(ChallengeInput, body));
  }

  @Patch(':id')
  patch(@Param('id') id: string, @Body() body: unknown) {
    return this.service.setActive(id, parse(ChallengePatch, body).active);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Challenge.name, schema: ChallengeSchema },
      { name: ChallengeEntry.name, schema: ChallengeEntrySchema },
    ]),
    WalletModule,
    CoachShareModule,
  ],
  providers: [ChallengesService],
  controllers: [ChallengesController, AdminChallengesController],
})
export class ChallengesModule {}
