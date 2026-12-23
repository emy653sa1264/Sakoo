import { Body, Controller, Get, HttpCode, Injectable, Logger, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type Connection, type HydratedDocument, type Model, Types, isValidObjectId } from 'mongoose';
import {
  DEFAULT_GAME_MISSIONS,
  GameBoardQuery,
  GameLogInput,
  GameMissionInput,
  GameMissionPatch,
  levelOf,
  toPersianDigits,
  type AdminGameDto,
  type Game,
  type GameActivityKind,
  type GameBoardDto,
  type GameDto,
  type GameMetric,
  type GameMissionDto,
  type GamePeriod,
  isMinor,
} from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';
import { groupBy } from '../common/group-by.js';
import { DomainEvents, type GameActivityEvent } from '../notifications/domain-events.js';
import { SettingsService } from '../settings/settings.module.js';
import { BadgesService } from '../training/badges.service.js';
import { TrainingModule } from '../training/training.module.js';
import { addDays, jalaliMonthStart, tehranDate, weekStart } from '../training/tehran.js';

/** One thing a user did, with the points it earned. A finished mission is a row too (`kind: mission`). */
@Schema({ collection: 'game_activity', timestamps: { createdAt: true, updatedAt: false } })
export class GameActivity {
  @Prop({ type: Types.ObjectId, required: true }) userId: Types.ObjectId;
  @Prop({ required: true, type: String }) kind: GameActivityKind | 'mission';
  @Prop({ required: true }) ref: string;
  /** Tehran calendar date. */
  @Prop({ required: true }) day: string;
  @Prop({ required: true }) points: number;
  /** Steps walked, or the weight in kg (private to its owner). */
  @Prop() value?: number;
}
const GameActivitySchema = SchemaFactory.createForClass(GameActivity);
GameActivitySchema.index({ userId: 1, kind: 1, ref: 1 }, { unique: true });
GameActivitySchema.index({ day: 1, userId: 1 });

@Schema({ collection: 'game_missions', timestamps: true })
export class GameMission {
  /** Set on the built-in missions only. */
  @Prop() key?: string;
  @Prop({ required: true }) title: string;
  @Prop({ required: true, type: String }) game: Game;
  @Prop({ required: true, type: String }) metric: GameMetric;
  @Prop({ required: true }) target: number;
  @Prop({ required: true, type: String }) period: GamePeriod;
  @Prop({ required: true }) points: number;
  @Prop({ default: '' }) sponsorName: string;
  @Prop({ default: '' }) sponsorUrl: string;
  @Prop({ default: true }) active: boolean;
}
const GameMissionSchema = SchemaFactory.createForClass(GameMission);
GameMissionSchema.index({ key: 1 }, { unique: true, partialFilterExpression: { key: { $type: 'string' } } });
type MissionDocument = HydratedDocument<GameMission>;

/** Bonuses are not activity: they never keep a streak alive. */
const NOT_ACTIVE: GameActivity['kind'][] = ['mission', 'badge'];
const TOP = 20;
/** Smaller groups are not ranked: one active member would beat every real team. */
const MIN_TEAM = 3;
const LEVEL_BADGES = [3, 5, 7, 10];
const STREAK_BADGES = [7, 30, 100];

const isDup = (e: unknown) => (e as { code?: number })?.code === 11000;
const has = (u: UserDocument, ...roles: string[]) => u.roles.some((r) => roles.includes(r.role) && r.status === 'approved');
/** The weight game is for adults. By birth date; accounts without one count as adults only through a role adults hold. */
const isAdult = (u: UserDocument) => (u.birthDate ? !isMinor(u.birthDate) : has(u, 'parent', 'coach', 'club_manager', 'legal_entity', 'seller'));

function periodRange(period: GamePeriod, day: string): { from: string; to: string } {
  if (period === 'day') return { from: day, to: day };
  if (period === 'week') return { from: weekStart(day), to: addDays(weekStart(day), 6) };
  const from = jalaliMonthStart(day);
  return { from, to: addDays(jalaliMonthStart(addDays(from, 32)), -1) };
}

const missionDto = (m: MissionDocument): GameMissionDto => ({
  id: m.id as string,
  title: m.title,
  game: m.game,
  metric: m.metric,
  target: m.target,
  period: m.period,
  points: m.points,
  sponsorName: m.sponsorName,
  sponsorUrl: m.sponsorUrl,
  active: m.active,
});

/**
 * The gamification engine. Modules report activity through `DomainEvents.GameActivity`; this turns it into points, grants
 * missions and badges and ranks players and teams, all without an admin. Points have no money value.
 */
@Injectable()
export class GameService {
  private readonly log = new Logger(GameService.name);

  constructor(
    @InjectModel(GameActivity.name) private readonly activity: Model<GameActivity>,
    @InjectModel(GameMission.name) private readonly missions: Model<GameMission>,
    @InjectConnection() private readonly connection: Connection,
    private readonly settings: SettingsService,
    private readonly badges: BadgesService,
  ) {}

  private col(name: string) {
    return this.connection.collection(name);
  }

  @OnEvent(DomainEvents.GameActivity, { async: true })
  async onActivity(e: GameActivityEvent) {
    try {
      const userId = new Types.ObjectId(e.userId);
      if (e.undo) {
        await this.activity.deleteOne({ userId, kind: e.kind, ref: e.ref });
        return;
      }
      const points = (await this.settings.get()).gamePoints[e.kind];
      await this.add(userId, e.kind, e.ref, e.day ?? tehranDate(), points);
    } catch (err) {
      this.log.error(`game activity ${e.kind}:${e.ref} failed: ${err}`);
    }
  }

  /** Records an activity once and grants what it completes. */
  private async add(userId: Types.ObjectId, kind: GameActivityKind, ref: string, day: string, points: number) {
    try {
      await this.activity.create({ userId, kind, ref, day, points });
    } catch (e) {
      if (!isDup(e)) throw e;
      return;
    }
    await this.evaluate(userId, day);
  }

  /** The active missions, creating the built-in ones on first use. */
  private async activeMissions(): Promise<MissionDocument[]> {
    if (!(await this.missions.exists({}))) {
      try {
        await this.missions.insertMany(DEFAULT_GAME_MISSIONS, { ordered: false });
      } catch (e) {
        if (!isDup(e)) throw e;
      }
    }
    return this.missions.find({ active: true }).sort({ createdAt: 1, _id: 1 }).exec();
  }

  private async count(userId: Types.ObjectId, metric: GameMetric, day: { $gte: string; $lte: string }): Promise<number> {
    if (metric === 'active_days') return (await this.activity.distinct('day', { userId, day, kind: { $nin: NOT_ACTIVE } })).length;
    if (metric !== 'steps') return this.activity.countDocuments({ userId, day, kind: metric });
    const [row] = await this.activity.aggregate<{ n: number }>([{ $match: { userId, day, kind: 'steps' } }, { $group: { _id: null, n: { $sum: '$value' } } }]);
    return row?.n ?? 0;
  }

  /** Progress of every active mission in the periods containing `day`; a mission that is complete pays its points once per period. */
  private async evaluate(userId: Types.ObjectId, day: string): Promise<GameDto['missions']> {
    const out = await Promise.all(
      (await this.activeMissions()).map(async (m) => {
        const { from, to } = periodRange(m.period, day);
        const ref = `${m.id}:${from}`;
        const have = await this.count(userId, m.metric, { $gte: from, $lte: to });
        let done = !!(await this.activity.exists({ userId, kind: 'mission', ref }));
        if (!done && have >= m.target) {
          await this.activity.create({ userId, kind: 'mission', ref, day, points: m.points }).catch((e: unknown) => {
            if (!isDup(e)) throw e;
          });
          done = true;
        }
        return { ...missionDto(m), have: Math.min(have, m.target), done };
      }),
    );
    await this.giveBadges(userId);
    return out;
  }

  /** Level and streak badges; only students have a badge page. */
  private async giveBadges(userId: Types.ObjectId) {
    if (!(await this.col('users').findOne({ _id: userId, roles: { $elemMatch: { role: 'student', status: 'approved' } } }, { projection: { _id: 1 } }))) return;
    const [{ level }, streak] = [levelOf(await this.sum({ userId })), await this.streak(userId)];
    const earned = [
      ...LEVEL_BADGES.filter((n) => level >= n).map((n) => ({ key: `game:level-${n}`, title: `سطح ${toPersianDigits(n)}` })),
      ...STREAK_BADGES.filter((n) => streak >= n).map((n) => ({ key: `game:streak-${n}`, title: `${toPersianDigits(n)} روز استمرار` })),
    ];
    if (!earned.length) return;
    const have = new Set((await this.col('badges').find({ studentId: userId, key: { $in: earned.map((b) => b.key) } }).toArray()).map((b) => b.key as string));
    for (const b of earned) if (!have.has(b.key)) await this.badges.award(userId, { kind: 'milestone', ...b });
  }

  private async sum(match: Record<string, unknown>): Promise<number> {
    const [row] = await this.activity.aggregate<{ n: number }>([{ $match: match }, { $group: { _id: null, n: { $sum: '$points' } } }]);
    return row?.n ?? 0;
  }

  private async streak(userId: Types.ObjectId): Promise<number> {
    const days = new Set(await this.activity.distinct('day', { userId, kind: { $nin: NOT_ACTIVE } }));
    let day = tehranDate();
    // Today can still be saved, so an unfinished today does not break the streak.
    if (!days.has(day)) day = addDays(day, -1);
    let n = 0;
    for (; days.has(day); day = addDays(day, -1)) n++;
    return n;
  }

  private async childrenOf(user: UserDocument) {
    const links = await this.col('parent_links').find({ parentId: user._id }).toArray();
    if (!links.length) return [];
    return this.col('users').find({ _id: { $in: links.map((l) => l.studentId as Types.ObjectId) } }, { projection: { firstName: 1, lastName: 1 } }).toArray();
  }

  async me(user: UserDocument): Promise<GameDto> {
    const today = tehranDate();
    // First: it may still add points (a mission whose grant was interrupted).
    const missions = await this.evaluate(user._id, today);
    const adult = isAdult(user);
    const [points, weekPoints, streak, steps, weights, children] = await Promise.all([
      this.sum({ userId: user._id }),
      this.sum({ userId: user._id, day: { $gte: weekStart(today) } }),
      this.streak(user._id),
      this.activity.findOne({ userId: user._id, kind: 'steps', ref: today }).lean(),
      adult ? this.activity.find({ userId: user._id, kind: 'weight' }).sort({ day: -1 }).limit(12).lean() : [],
      this.childrenOf(user),
    ]);
    const done = new Set((await this.activity.find({ userId: user._id, kind: 'family', day: today }).lean()).map((a) => a.ref));
    return {
      points,
      weekPoints,
      level: levelOf(points),
      streak,
      todaySteps: steps?.value ?? 0,
      canLogWeight: adult,
      weights: weights.map((w) => ({ day: w.day, value: w.value! })).reverse(),
      children: children.map((c) => ({ id: String(c._id), name: [c.firstName, c.lastName].filter(Boolean).join(' '), doneToday: done.has(`${today}:${String(c._id)}`) })),
      missions: missions.filter((m) => adult || m.metric !== 'weight'),
    };
  }

  async logActivity(user: UserDocument, input: GameLogInput): Promise<GameDto> {
    const day = tehranDate();
    const { gamePoints } = await this.settings.get();
    if (input.kind === 'family') {
      const child = isValidObjectId(input.childId) ? new Types.ObjectId(input.childId) : null;
      if (!child || !(await this.col('parent_links').findOne({ parentId: user._id, studentId: child }))) throw new AppException('CHILD_NOT_FOUND', 'این فرزند به حساب شما وصل نیست.', 404);
      await this.add(user._id, 'family', `${day}:${String(child)}`, day, gamePoints.family);
      // The child earns once a day, however many parents log it.
      await this.add(child, 'family', day, day, gamePoints.family);
      return this.me(user);
    }
    if (input.kind === 'weight' && !isAdult(user)) throw new AppException('ADULTS_ONLY', 'ثبت وزن فقط برای بزرگسالان است.', 403);
    // Steps: one number per day that can be corrected. Weight: points for logging once a week, never for losing.
    const ref = input.kind === 'steps' ? day : weekStart(day);
    const points = input.kind === 'steps' ? Math.floor(input.value / 1000) * gamePoints.steps : gamePoints.weight;
    const save = () => this.activity.updateOne({ userId: user._id, kind: input.kind, ref }, { $set: { day, value: input.value, points } }, { upsert: true });
    await save().catch((e: unknown) => {
      if (!isDup(e)) throw e;
      return save();
    });
    return this.me(user);
  }

  // shortcut: ranks are summed on each read; keep weekly totals per user if a week passes about 100k rows.
  async board(user: UserDocument, q: GameBoardQuery): Promise<GameBoardDto> {
    const match = q.period === 'week' ? { day: { $gte: weekStart(tehranDate()) } } : {};
    const totals = await this.activity.aggregate<{ _id: Types.ObjectId; points: number }>([
      { $match: match },
      { $group: { _id: '$userId', points: { $sum: '$points' } } },
      { $match: { points: { $gt: 0 } } },
      { $sort: { points: -1, _id: 1 } },
    ]);
    const ranked = q.scope === 'teams' ? await this.teams(user, totals) : totals.map((t) => ({ id: t._id, points: t.points, me: t._id.equals(user._id) }));
    const top = ranked.slice(0, TOP);
    const users = await this.col('users').find({ _id: { $in: top.map((r) => r.id) } }, { projection: { firstName: 1, lastName: 1 } }).toArray();
    const mine = ranked.find((r) => r.me);
    return {
      rows: top.map((r) => {
        const u = users.find((x) => r.id.equals(x._id as Types.ObjectId));
        const last = (u?.lastName as string | undefined) ?? '';
        // Players may be children: others see a first name and an initial only. Coaches are public.
        const name = q.scope === 'teams' ? `تیم ${[u?.firstName, last].filter(Boolean).join(' ')}` : [u?.firstName, last.slice(0, 1)].filter(Boolean).join(' ') || 'بازیکن';
        return { name, points: r.points, me: r.me };
      }),
      ...(mine ? { myRank: 1 + ranked.filter((r) => r.points > mine.points).length } : {}),
    };
  }

  /** A team is a coach's active students, ranked by points per member so size is no advantage. */
  private async teams(user: UserDocument, totals: { _id: Types.ObjectId; points: number }[]) {
    const points = new Map(totals.map((t) => [String(t._id), t.points]));
    const links = await this.col('coach_links').find({ status: 'active' }, { projection: { coachId: 1, studentId: 1 } }).toArray();
    return [...groupBy(links, (l) => String(l.coachId))]
      .filter(([, members]) => members.length >= MIN_TEAM)
      .map(([coachId, members]) => ({
        id: new Types.ObjectId(coachId),
        points: Math.round(members.reduce((n, m) => n + (points.get(String(m.studentId)) ?? 0), 0) / members.length),
        me: coachId === user.id || members.some((m) => user._id.equals(m.studentId as Types.ObjectId)),
      }))
      .filter((t) => t.points > 0)
      .sort((a, b) => b.points - a.points);
  }

  // ── admin ──────────────────────────────────────────────────────────────

  async admin(): Promise<AdminGameDto> {
    await this.activeMissions();
    const [list, done, players, points, { gamePoints }] = await Promise.all([
      this.missions.find().sort({ active: -1, createdAt: 1, _id: 1 }).exec(),
      this.activity.aggregate<{ _id: string; n: number }>([{ $match: { kind: 'mission' } }, { $group: { _id: { $arrayElemAt: [{ $split: ['$ref', ':'] }, 0] }, n: { $sum: 1 } } }]),
      this.activity.distinct('userId'),
      this.sum({}),
      this.settings.get(),
    ]);
    const completions = new Map(done.map((d) => [d._id, d.n]));
    return {
      points: gamePoints,
      stats: { players: players.length, points, missionsDone: done.reduce((n, d) => n + d.n, 0) },
      missions: list.map((m) => ({ ...missionDto(m), completions: completions.get(m.id as string) ?? 0 })),
    };
  }

  async createMission(input: GameMissionInput) {
    await this.activeMissions();
    await this.missions.create(input);
    return this.admin();
  }

  async setMissionActive(id: string, active: boolean) {
    const m = isValidObjectId(id) ? await this.missions.findByIdAndUpdate(id, { $set: { active } }) : null;
    if (!m) throw new AppException('NOT_FOUND', 'مأموریت پیدا نشد.', 404);
    return this.admin();
  }
}

/** Free for every signed-in member. */
@Controller('game')
export class GameController {
  constructor(private readonly service: GameService) {}
  @Get('me') me(@CurrentUser() user: UserDocument) { return this.service.me(user); }
  @Post('log') @HttpCode(200) log(@CurrentUser() user: UserDocument, @Body() body: unknown) { return this.service.logActivity(user, parse(GameLogInput, body)); }
  @Get('leaderboard') board(@CurrentUser() user: UserDocument, @Query() query: unknown) { return this.service.board(user, parse(GameBoardQuery, query)); }
}

@Controller('admin/game')
@Roles('super_admin')
export class AdminGameController {
  constructor(private readonly service: GameService) {}
  @Get() get() { return this.service.admin(); }
  @Post('missions') create(@Body() body: unknown) { return this.service.createMission(parse(GameMissionInput, body)); }
  @Patch('missions/:id') patch(@Param('id') id: string, @Body() body: unknown) { return this.service.setMissionActive(id, parse(GameMissionPatch, body).active); }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: GameActivity.name, schema: GameActivitySchema },
      { name: GameMission.name, schema: GameMissionSchema },
    ]),
    TrainingModule,
  ],
  providers: [GameService],
  controllers: [GameController, AdminGameController],
})
export class GameModule {}
