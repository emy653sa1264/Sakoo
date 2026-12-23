import { Body, Controller, Get, HttpCode, Injectable, Module, Param, Patch, Post } from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type Connection, type HydratedDocument, type Model, Types, isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { LeagueApproval, LeagueInput, POINTS_PER_STAGE, leagueProgress, type LeagueDto, type LeaguePendingDto, type LeagueStage, type LeagueStageProgress } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';
import { ConsentService } from '../consent/consent.module.js';
import { groupBy } from '../common/group-by.js';
import { tehranDate } from '../training/tehran.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { WalletService } from '../wallet/wallet.service.js';
import { CoachShareModule, CoachShareService } from '../coach-share/coach-share.module.js';

@Schema({ collection: 'leagues', timestamps: true })
export class League {
  @Prop({ required: true }) title: string;
  /** Entry fee, Toman; 0 = free. */
  @Prop({ required: true, default: 0 }) fee: number;
  @Prop({ required: true }) startsAt: Date;
  @Prop({ required: true }) endsAt: Date;
  @Prop({ type: [Object], required: true }) stages: LeagueStage[];
  @Prop({ default: true }) active: boolean;
}
const LeagueSchema = SchemaFactory.createForClass(League);
type LeagueDocument = HydratedDocument<League>;

@Schema({ collection: 'league_entries', timestamps: true })
export class LeagueEntry {
  @Prop({ type: Types.ObjectId, required: true }) leagueId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true }) userId: Types.ObjectId;
  @Prop({ required: true }) joinedAt: Date;
  /** Coach and parent missions approved, as `stage:mission`. */
  @Prop({ type: [String], default: [] }) approved: string[];
}
const LeagueEntrySchema = SchemaFactory.createForClass(LeagueEntry);
LeagueEntrySchema.index({ leagueId: 1, userId: 1 }, { unique: true });
type EntryDocument = HydratedDocument<LeagueEntry>;

const notFound = () => new AppException('NOT_FOUND', 'لیگ پیدا نشد.', 404);
const closed = () => new AppException('LEAGUE_CLOSED', 'این لیگ فعال نیست.', 409);
const isOpen = (l: League) => l.active && l.endsAt > new Date();

@Injectable()
export class LeaguesService {
  constructor(
    @InjectModel(League.name) private readonly leagues: Model<League>,
    @InjectModel(LeagueEntry.name) private readonly entries: Model<LeagueEntry>,
    @InjectConnection() private readonly connection: Connection,
    private readonly wallet: WalletService,
    private readonly shares: CoachShareService,
    private readonly consent: ConsentService,
  ) {}

  private col(name: string) {
    return this.connection.collection(name);
  }

  private async find(id: string) {
    const l = isValidObjectId(id) ? await this.leagues.findById(id) : null;
    if (!l) throw notFound();
    return l;
  }

  /** Each player's activity between joining and the end of the league, read from the real records; one query per source. */
  private async progress(l: League, players: EntryDocument[]): Promise<Map<string, LeagueStageProgress[]>> {
    if (!players.length) return new Map();
    const ids = players.map((e) => e.userId);
    const to = tehranDate(l.endsAt);
    const first = players.map((e) => tehranDate(e.joinedAt)).sort()[0]!;
    const [sessions, challenges, courses] = await Promise.all([
      this.col('class_sessions').find({ date: { $gte: first, $lte: to }, recordedAt: { $exists: true }, 'attendance.studentId': { $in: ids } }, { projection: { date: 1, attendance: 1 } }).toArray(),
      this.col('challenge_entries').find({ userId: { $in: ids }, paid: true }, { projection: { userId: 1, days: 1 } }).toArray(),
      this.col('course_enrollments').find({ userId: { $in: ids }, paid: true }, { projection: { userId: 1, doneAt: 1 } }).toArray(),
    ]);
    const attended = new Map<string, string[]>();
    for (const s of sessions) {
      for (const a of s.attendance as { studentId: Types.ObjectId; status: string }[]) {
        if (a.status !== 'present' && a.status !== 'late') continue;
        const key = String(a.studentId);
        attended.set(key, [...(attended.get(key) ?? []), s.date as string]);
      }
    }
    const checkins = groupBy(challenges, (r) => String(r.userId));
    const lessons = groupBy(courses, (r) => String(r.userId));
    return new Map(players.map((e) => {
      const key = String(e.userId);
      const from = tehranDate(e.joinedAt);
      const inRange = (d: string) => d >= from && d <= to;
      const counts = {
        attendance: (attended.get(key) ?? []).filter(inRange).length,
        checkin: (checkins.get(key) ?? []).flatMap((c) => (c.days ?? []) as string[]).filter(inRange).length,
        lesson: (lessons.get(key) ?? []).flatMap((c) => (c.doneAt ?? []) as Date[]).filter((d) => d >= e.joinedAt && d <= l.endsAt).length,
      };
      return [e.id as string, leagueProgress(l.stages, counts, e.approved)];
    }));
  }

  async dto(l: LeagueDocument, userId?: Types.ObjectId): Promise<LeagueDto> {
    // shortcut: every player is evaluated on each read; store the stage count on the entry if a league passes a few hundred players.
    const players = await this.entries.find({ leagueId: l._id }).sort({ joinedAt: 1 });
    const progress = await this.progress(l, players);
    const rows = players.map((e) => ({ e, progress: progress.get(e.id as string)! }));
    const scored = rows.map((r) => ({ ...r, stagesDone: r.progress.filter((s) => s.done).length })).sort((a, b) => b.stagesDone - a.stagesDone);
    const rankOf = (n: number) => 1 + scored.filter((r) => r.stagesDone > n).length;
    const mine = scored.find((r) => userId && r.e.userId.equals(userId));
    const top = scored.slice(0, 10);
    const users = await this.col('users').find({ _id: { $in: top.map((r) => r.e.userId) } }, { projection: { firstName: 1, lastName: 1 } }).toArray();
    // Players may be children: others see a first name and an initial only.
    const nameOf = (id: Types.ObjectId) => {
      const u = users.find((x) => id.equals(x._id as Types.ObjectId));
      return [u?.firstName as string | undefined, (u?.lastName as string | undefined)?.slice(0, 1)].filter(Boolean).join(' ') || 'بازیکن';
    };
    return {
      id: l.id as string,
      title: l.title,
      fee: l.fee,
      startsAt: l.startsAt.toISOString(),
      endsAt: l.endsAt.toISOString(),
      active: l.active,
      ended: l.endsAt <= new Date(),
      players: players.length,
      stages: l.stages,
      ...(mine ? { me: { points: mine.stagesDone * POINTS_PER_STAGE, stagesDone: mine.stagesDone, rank: rankOf(mine.stagesDone), progress: mine.progress } } : {}),
      ranking: top.map((r) => ({ name: nameOf(r.e.userId), points: r.stagesDone * POINTS_PER_STAGE, me: r === mine })),
    };
  }

  /** Running leagues, plus the ones the student played. */
  async forStudent(user: UserDocument) {
    const joined = (await this.entries.find({ userId: user._id }, { leagueId: 1 })).map((e) => e.leagueId);
    const list = await this.leagues.find({ $or: [{ active: true, endsAt: { $gt: new Date() } }, { _id: { $in: joined } }] }).sort({ createdAt: -1 }).limit(10);
    return { items: await Promise.all(list.map((l) => this.dto(l, user._id))) };
  }

  async join(user: UserDocument, id: string) {
    const l = await this.find(id);
    const refId = `${l.id}:${user.id}`;
    // A payment whose join was interrupted is always completed, also after the league closed.
    if (!isOpen(l) && !(await this.wallet.hasEntry(`league:${refId}`))) throw closed();
    if (l.fee > 0 && !(await this.entries.exists({ leagueId: l._id, userId: user._id }))) {
      const pay = () => this.wallet.debit(user._id, l.fee, { kind: 'league_fee', description: `ورود به لیگ «${l.title}»`, idempotencyKey: `league:${refId}`, ref: { type: 'league', id: refId } });
      // Already paid: only the entry is missing, no new approval is needed.
      if (await this.wallet.hasEntry(`league:${refId}`)) await pay();
      else await this.consent.guard(user, { kind: 'league', key: l.id as string, title: `ورود به لیگ «${l.title}»`, amount: l.fee, link: '/student/leagues' }, pay);
      await this.shares.onFee('league', { payerId: user._id, refId, refType: 'league', title: `لیگ ${l.title}`, amount: l.fee });
    }
    await this.entries.updateOne({ leagueId: l._id, userId: user._id }, { $setOnInsert: { joinedAt: new Date(), approved: [] } }, { upsert: true });
    return this.dto(l, user._id);
  }

  /** Missions waiting for this coach or parent, in the current stage of their students or children. */
  async pending(user: UserDocument, as: 'coach' | 'parent'): Promise<{ items: LeaguePendingDto[] }> {
    const links = as === 'coach'
      ? await this.col('coach_links').find({ coachId: user._id, status: 'active' }).toArray()
      : await this.col('parent_links').find({ parentId: user._id }).toArray();
    const studentIds = links.map((x) => x.studentId as Types.ObjectId);
    // A student with no linked parent must not get stuck: the coach confirms the parent missions instead.
    const withParent = as === 'coach' ? new Set((await this.col('parent_links').distinct('studentId', { studentId: { $in: studentIds } })).map(String)) : new Set<string>();
    const mine = (kind: string, studentId: Types.ObjectId) => kind === as || (as === 'coach' && kind === 'parent' && !withParent.has(String(studentId)));
    const running = await this.leagues.find({ active: true, endsAt: { $gt: new Date() } });
    const players = await this.entries.find({ leagueId: { $in: running.map((l) => l._id) }, userId: { $in: studentIds } });
    const users = await this.col('users').find({ _id: { $in: players.map((e) => e.userId) } }, { projection: { firstName: 1, lastName: 1 } }).toArray();
    const items: LeaguePendingDto[] = [];
    for (const l of running) {
      const entries = players.filter((e) => e.leagueId.equals(l._id));
      const all = await this.progress(l, entries);
      for (const e of entries) {
        const progress = all.get(e.id as string)!;
        const stage = progress.findIndex((s) => !s.done);
        if (stage < 0) continue;
        const u = users.find((x) => e.userId.equals(x._id as Types.ObjectId));
        l.stages[stage]!.missions.forEach((m, mission) => {
          if (!mine(m.kind, e.userId) || progress[stage]!.missions[mission]!.done) return;
          items.push({ entryId: e.id as string, stage, mission, studentName: [u?.firstName, u?.lastName].filter(Boolean).join(' '), leagueTitle: l.title, stageTitle: l.stages[stage]!.title, missionTitle: m.title });
        });
      }
    }
    return { items };
  }

  async approve(user: UserDocument, as: 'coach' | 'parent', input: z.infer<typeof LeagueApproval>) {
    const waiting = (await this.pending(user, as)).items.some((p) => p.entryId === input.entryId && p.stage === input.stage && p.mission === input.mission);
    if (!waiting) throw new AppException('MISSION_NOT_PENDING', 'این مأموریت در انتظار تأیید شما نیست.', 409);
    await this.entries.updateOne({ _id: input.entryId }, { $addToSet: { approved: `${input.stage}:${input.mission}` } });
    return this.pending(user, as);
  }

  async all() {
    const list = await this.leagues.find().sort({ createdAt: -1 }).limit(20);
    return { items: await Promise.all(list.map((l) => this.dto(l))) };
  }

  async create(input: z.infer<typeof LeagueInput>) {
    const startsAt = new Date();
    return this.dto(await this.leagues.create({ title: input.title, fee: input.fee, stages: input.stages, startsAt, endsAt: new Date(startsAt.getTime() + input.days * 86_400_000) }));
  }

  async setActive(id: string, active: boolean) {
    const l = await this.find(id);
    l.active = active;
    await l.save();
    return this.dto(l);
  }
}

@Controller('leagues')
@Roles('student')
export class LeaguesController {
  constructor(private readonly service: LeaguesService) {}
  @Get() list(@CurrentUser() user: UserDocument) { return this.service.forStudent(user); }
  @Post(':id/join') @HttpCode(200) join(@CurrentUser() user: UserDocument, @Param('id') id: string) { return this.service.join(user, id); }
}

@Controller('coach/leagues')
@Roles('coach')
export class CoachLeaguesController {
  constructor(private readonly service: LeaguesService) {}
  @Get() pending(@CurrentUser() user: UserDocument) { return this.service.pending(user, 'coach'); }
  @Post('approve') @HttpCode(200) approve(@CurrentUser() user: UserDocument, @Body() body: unknown) { return this.service.approve(user, 'coach', parse(LeagueApproval, body)); }
}

@Controller('parent/leagues')
@Roles('parent')
export class ParentLeaguesController {
  constructor(private readonly service: LeaguesService) {}
  @Get() pending(@CurrentUser() user: UserDocument) { return this.service.pending(user, 'parent'); }
  @Post('approve') @HttpCode(200) approve(@CurrentUser() user: UserDocument, @Body() body: unknown) { return this.service.approve(user, 'parent', parse(LeagueApproval, body)); }
}

@Controller('admin/leagues')
@Roles('super_admin')
export class AdminLeaguesController {
  constructor(private readonly service: LeaguesService) {}
  @Get() list() { return this.service.all(); }
  @Post() create(@Body() body: unknown) { return this.service.create(parse(LeagueInput, body)); }
  @Patch(':id') patch(@Param('id') id: string, @Body() body: unknown) { return this.service.setActive(id, parse(z.object({ active: z.boolean() }).strict(), body).active); }
}

@Module({
  imports: [MongooseModule.forFeature([{ name: League.name, schema: LeagueSchema }, { name: LeagueEntry.name, schema: LeagueEntrySchema }]), WalletModule, CoachShareModule],
  providers: [LeaguesService],
  controllers: [LeaguesController, CoachLeaguesController, ParentLeaguesController, AdminLeaguesController],
})
export class LeaguesModule {}
