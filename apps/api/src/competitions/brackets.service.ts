import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { CompetitionStatus, computeStandings, eliminationPlacements, generateBracket, rankLabel } from '@seko/shared';
import type {
  BracketDto,
  BracketEntry,
  BracketSummaryDto,
  ConfirmedResult,
  FinalStandingDto,
  GenerateReportDto,
  MatchDto,
  MatchResultInput,
  MatchStatus,
  ParticipantDto,
  PlannedMatch,
  StandingDto,
} from '@seko/shared';
import {
  Competition,
  CompetitionBracket,
  type CompetitionBracketDocument,
  CompetitionCategory,
  type CompetitionDocument,
  CompetitionMatch,
  type CompetitionMatchDocument,
  CompetitionRegistration,
} from './competition.schema.js';
import { actorOf, invalidState, isDup, matchNotFound, oneOf } from './competitions.helpers.js';
import { CompetitionsService } from './competitions.service.js';
import { RegistrationsService } from './registrations.service.js';
import { CardsService } from './cards.service.js';
import { AppException } from '../common/errors.js';
import type { UserDocument } from '../users/user.schema.js';

export type CompetitionMatchDto = MatchDto & { competitionId: string; competitionTitle: string; categoryLabel: string };
type Participants = CompetitionBracketDocument['participants'];

const RESULT_STATUSES: MatchStatus[] = ['submitted', 'confirmed'];

/** Preview, generation/regeneration of brackets, results, advancement, standings. */
@Injectable()
export class BracketsService {
  constructor(
    @InjectModel(CompetitionBracket.name) private readonly brackets: Model<CompetitionBracket>,
    @InjectModel(CompetitionMatch.name) private readonly matches: Model<CompetitionMatch>,
    @InjectModel(CompetitionCategory.name) private readonly categories: Model<CompetitionCategory>,
    @InjectModel(CompetitionRegistration.name) private readonly regs: Model<CompetitionRegistration>,
    @InjectModel(Competition.name) private readonly competitions: Model<Competition>,
    private readonly comps: CompetitionsService,
    private readonly registrations: RegistrationsService,
    private readonly cards: CardsService,
  ) {}

  // ── dto ────────────────────────────────────────────────────────────────

  private participant(map: Participants, id: Types.ObjectId | null | undefined): ParticipantDto | undefined {
    if (!id) return undefined;
    const p = map[String(id)];
    return { registrationId: String(id), athleteName: p?.athleteName ?? '-', ...(p?.clubName ? { clubName: p.clubName } : {}), ...(p?.bibNumber !== undefined ? { bibNumber: p.bibNumber } : {}) };
  }

  matchDto(m: CompetitionMatchDocument, map: Participants, hideResult = false): MatchDto {
    const result = !hideResult && !m.bye;
    return {
      id: m.id,
      bracketId: String(m.bracketId),
      categoryId: String(m.categoryId),
      round: m.round,
      number: m.number,
      ...(m.oneRegId ? { one: this.participant(map, m.oneRegId) } : {}),
      ...(m.twoRegId ? { two: this.participant(map, m.twoRegId) } : {}),
      bye: m.bye,
      status: hideResult && RESULT_STATUSES.includes(m.status) ? 'ready' : m.status,
      ...(m.bye ? { winner: m.oneRegId ? ('one' as const) : ('two' as const) } : {}),
      ...(result && m.winner ? { winner: m.winner } : {}),
      ...(result && m.scoreOne !== undefined ? { scoreOne: m.scoreOne, scoreTwo: m.scoreTwo, ...(m.technicalOne !== undefined ? { technicalOne: m.technicalOne } : {}), ...(m.technicalTwo !== undefined ? { technicalTwo: m.technicalTwo } : {}) } : {}),
      ...(m.refereeId ? { refereeId: String(m.refereeId) } : {}),
      ...(m.court ? { court: m.court } : {}),
      ...(m.scheduledAt ? { scheduledAt: m.scheduledAt.toISOString() } : {}),
      ...(result && m.submittedAt ? { submittedAt: m.submittedAt.toISOString() } : {}),
      ...(result && m.confirmedAt ? { confirmedAt: m.confirmedAt.toISOString() } : {}),
      corrections: m.corrections.length,
    };
  }

  private standingsOf(b: CompetitionBracketDocument, ms: CompetitionMatchDocument[], comp: Pick<Competition, 'rules'>): StandingDto[] {
    const ids = Object.keys(b.participants);
    const rows = computeStandings(ids, this.confirmedResults(ms), { rules: comp.rules.scoring, tieBreakers: comp.rules.tieBreakers });
    return rows.map(({ id, ...r }) => ({ ...r, participant: this.participant(b.participants, new Types.ObjectId(id))! }));
  }

  private confirmedResults(ms: CompetitionMatchDocument[]): ConfirmedResult[] {
    return ms
      .filter((m) => m.status === 'confirmed' && m.oneRegId && m.twoRegId)
      .map((m) => ({
        one: String(m.oneRegId),
        two: String(m.twoRegId),
        scoreOne: m.scoreOne ?? 0,
        scoreTwo: m.scoreTwo ?? 0,
        technicalOne: m.technicalOne,
        technicalTwo: m.technicalTwo,
        winner: m.winner === 'draw' ? null : String(m.winnerRegId),
      }));
  }

  bracketDto(b: CompetitionBracketDocument, ms: CompetitionMatchDocument[], comp: Pick<Competition, 'rules'>, opts: { hideResults?: boolean; withMatches?: boolean } = {}): BracketDto {
    const withMatches = opts.withMatches !== false;
    const sorted = [...ms].sort((x, y) => x.round - y.round || x.number - y.number);
    return {
      id: b.id,
      competitionId: String(b.competitionId),
      categoryId: String(b.categoryId),
      categoryLabel: b.categoryLabel,
      format: b.format,
      size: b.size,
      rounds: b.rounds,
      byes: b.byes,
      generationVersion: b.generationVersion,
      status: b.status,
      stale: b.stale,
      complete: b.complete,
      generatedAt: b.generatedAt.toISOString(),
      matches: withMatches ? sorted.map((m) => this.matchDto(m, b.participants, opts.hideResults)) : [],
      ...(b.format === 'round_robin' && withMatches && !opts.hideResults ? { standings: this.standingsOf(b, sorted, comp) } : {}),
    };
  }

  private async withMatches(list: CompetitionBracketDocument[]) {
    const ms = list.length ? await this.matches.find({ bracketId: { $in: list.map((b) => b._id) } }).exec() : [];
    return list.map((b) => ({ b, ms: ms.filter((m) => m.bracketId.equals(b._id)) }));
  }

  // ── groups ─────────────────────────────────────────────────────────────

  /** Athletes that would play: paid, eligible, in a non-merged category. */
  private async groups(comp: CompetitionDocument) {
    const cats = await this.categories.find({ competitionId: comp._id, mergedIntoId: { $exists: false } }).sort({ label: 1 }).exec();
    const regs = await this.regs.find({ competitionId: comp._id, status: 'registered', eligibility: 'eligible', categoryId: { $exists: true } }).sort({ paidAt: 1, _id: 1 }).exec();
    return cats.map((c) => ({ cat: c, regs: regs.filter((r) => r.categoryId!.equals(c._id)) }));
  }

  private async hasResults(bracketId: Types.ObjectId) {
    return (await this.matches.countDocuments({ bracketId, status: { $in: RESULT_STATUSES } })) > 0;
  }

  private entries(regs: { id: string; clubName?: string }[]): BracketEntry[] {
    return regs.map((r) => ({ id: r.id, ...(r.clubName ? { club: r.clubName.trim().toLowerCase() } : {}) }));
  }

  private options(comp: CompetitionDocument, seed: string) {
    return { format: comp.rules.format, roundRobinMax: comp.rules.roundRobinMax, shuffleSeed: seed };
  }

  async preview(user: UserDocument, id: string): Promise<BracketSummaryDto[]> {
    const comp = await this.comps.owned(user, id);
    const out: BracketSummaryDto[] = [];
    for (const g of await this.groups(comp)) {
      if (!g.regs.length) continue;
      const active = await this.brackets.findOne({ categoryId: g.cat._id, status: 'active' }).lean();
      const base = { categoryId: g.cat.id, categoryLabel: g.cat.label, athletes: g.regs.length };
      if (active && (await this.hasResults(active._id))) {
        out.push({ ...base, proposedFormat: active.format, byes: active.byes, matches: await this.matches.countDocuments({ bracketId: active._id }), status: 'locked' });
        continue;
      }
      if (g.regs.length < 2) {
        out.push({ ...base, proposedFormat: 'none', byes: 0, matches: 0, status: 'needs_merge' });
        continue;
      }
      const plan = generateBracket(this.entries(g.regs), this.options(comp, `${comp.id}:${g.cat.id}:preview`));
      const unweighed = comp.rules.weighInRequired && g.regs.some((r) => r.weighedWeight === undefined);
      out.push({ ...base, proposedFormat: plan.format, byes: plan.byes, matches: plan.matches.length, status: unweighed ? 'has_unweighed' : 'ready' });
    }
    return out;
  }

  /** Generates (or regenerates) the bracket of every category. Categories that already have results are kept. */
  async generate(user: UserDocument, id: string, now = new Date()): Promise<GenerateReportDto> {
    let comp = await this.comps.owned(user, id);
    if (comp.status === CompetitionStatus.RegistrationOpen && comp.registrationDeadline <= now) {
      comp = (await this.competitions.findOneAndUpdate({ _id: comp._id, status: CompetitionStatus.RegistrationOpen }, { $set: { status: CompetitionStatus.RegistrationClosed } }, { returnDocument: 'after' })) ?? (await this.comps.byId(id));
    }
    return this.generateFor(comp, user._id, actorOf(user), now);
  }

  async generateFor(comp: CompetitionDocument, by: Types.ObjectId | null, actor: { id: Types.ObjectId | string; role: string }, now: Date): Promise<GenerateReportDto> {
    if (oneOf(comp.status, CompetitionStatus.InProgress, CompetitionStatus.Finished)) throw invalidState('پس از شروع مسابقه جدول‌ها قفل است و بازتولید ممکن نیست.', 'BRACKETS_LOCKED');
    if (!oneOf(comp.status, CompetitionStatus.RegistrationClosed, CompetitionStatus.BracketsGenerated)) throw invalidState('پیش از تولید جدول، ثبت‌نام باید بسته شود.', 'REGISTRATION_STILL_OPEN');

    await this.registrations.releaseExpired(now, { competitionId: comp._id });
    const holds = await this.regs.countDocuments({ competitionId: comp._id, status: 'pending_payment' });
    if (holds) throw invalidState(`${holds} ثبت‌نام هنوز در انتظار پرداخت است؛ پس از قطعی‌شدن آن‌ها جدول تولید می‌شود.`, 'HOLDS_PENDING');
    const uncategorized = await this.regs.countDocuments({ competitionId: comp._id, status: 'registered', eligibility: 'eligible', categoryId: { $exists: false } });
    if (uncategorized) throw invalidState(`${uncategorized} ورزشکار هنوز دسته‌بندی نشده است؛ ابتدا دسته‌بندی را اجرا کنید.`, 'CATEGORIZATION_PENDING');
    if (comp.rules.weighInRequired) {
      const unweighed = await this.regs.countDocuments({ competitionId: comp._id, status: 'registered', eligibility: 'eligible', weighedWeight: { $exists: false } });
      if (unweighed) throw invalidState(`وزن‌کشی ${unweighed} ورزشکار هنوز تأیید نشده است.`, 'WEIGHIN_PENDING');
    }

    const report: GenerateReportDto = { generated: [], locked: [], skipped: [] };
    // Brackets of groups that were merged away.
    const merged = await this.categories.find({ competitionId: comp._id, mergedIntoId: { $exists: true } }).select({ _id: 1 }).lean();
    for (const m of merged) {
      const old = await this.brackets.findOne({ categoryId: m._id, status: 'active' });
      if (old && !(await this.hasResults(old._id))) await this.supersede(old);
    }

    for (const g of await this.groups(comp)) {
      const old = await this.brackets.findOne({ categoryId: g.cat._id, status: 'active' });
      if (old && (await this.hasResults(old._id))) {
        report.locked.push(g.cat.id);
        continue;
      }
      if (old) await this.supersede(old);
      if (g.regs.length < 2) {
        if (g.regs.length) report.skipped.push(g.cat.id);
        continue;
      }
      const last = await this.brackets.findOne({ categoryId: g.cat._id }).sort({ generationVersion: -1 }).lean();
      const version = (last?.generationVersion ?? 0) + 1;
      const plan = generateBracket(this.entries(g.regs), this.options(comp, `${comp.id}:${g.cat.id}:${version}`));
      const participants: Participants = {};
      for (const r of g.regs) participants[r.id] = { athleteName: r.athleteName, ...(r.clubName ? { clubName: r.clubName } : {}), ...(r.bibNumber !== undefined ? { bibNumber: r.bibNumber } : {}) };
      let bracket: CompetitionBracketDocument;
      try {
        bracket = await this.brackets.create({
          competitionId: comp._id,
          categoryId: g.cat._id,
          categoryLabel: g.cat.label,
          format: plan.format,
          size: plan.size,
          rounds: plan.rounds,
          byes: plan.byes,
          generationVersion: version,
          status: 'active',
          stale: false,
          complete: false,
          participants,
          ...(by ? { generatedBy: by } : {}),
          generatedAt: now,
        });
      } catch (e) {
        if (isDup(e)) throw invalidState('تولید جدول همزمان توسط درخواست دیگری انجام شد. دوباره تلاش کنید.', 'GENERATION_IN_PROGRESS');
        throw e;
      }
      await this.matches.insertMany(plan.matches.map((m) => this.toMatchDoc(comp._id, bracket, m)));
      report.generated.push({ categoryId: g.cat.id, bracketId: bracket.id, version });
    }

    await this.competitions.updateOne({ _id: comp._id, status: { $in: [CompetitionStatus.RegistrationClosed, CompetitionStatus.BracketsGenerated] } }, { $set: { status: CompetitionStatus.BracketsGenerated } });
    await this.comps.record(actor, 'bracket.generate', comp.id, {
      generated: { before: null, after: report.generated.map((g) => `${g.categoryId}@v${g.version}`) },
      locked: { before: null, after: report.locked },
      skipped: { before: null, after: report.skipped },
    });
    return report;
  }

  private toMatchDoc(competitionId: Types.ObjectId, bracket: CompetitionBracketDocument, m: PlannedMatch) {
    const one = m.one ? new Types.ObjectId(m.one) : null;
    const two = m.two ? new Types.ObjectId(m.two) : null;
    return {
      competitionId,
      bracketId: bracket._id,
      categoryId: bracket.categoryId,
      round: m.round,
      number: m.number,
      oneRegId: one,
      twoRegId: two,
      bye: !!m.bye,
      status: m.bye ? 'bye' : one && two ? 'ready' : 'pending',
      ...(m.next ? { next: m.next } : {}),
      // A bye's winner is already written into the next match by the plan.
      advanced: !!m.bye,
    };
  }

  /** Keeps the version row (history) but drops its result-less matches. */
  private async supersede(b: CompetitionBracketDocument) {
    const moved = await this.brackets.updateOne({ _id: b._id, status: 'active' }, { $set: { status: 'superseded', stale: false } });
    if (moved.modifiedCount) await this.matches.deleteMany({ bracketId: b._id });
  }

  // ── reads ──────────────────────────────────────────────────────────────

  async list(user: UserDocument, id: string): Promise<BracketDto[]> {
    const comp = await this.comps.owned(user, id);
    const active = await this.brackets.find({ competitionId: comp._id, status: 'active' }).sort({ categoryLabel: 1 }).exec();
    return (await this.withMatches(active)).map(({ b, ms }) => this.bracketDto(b, ms, comp));
  }

  async history(user: UserDocument, id: string): Promise<BracketDto[]> {
    const comp = await this.comps.owned(user, id);
    const all = await this.brackets.find({ competitionId: comp._id }).sort({ categoryLabel: 1, generationVersion: -1 }).exec();
    return all.map((b) => this.bracketDto(b, [], comp, { withMatches: false }));
  }

  async publicList(id: string): Promise<BracketDto[]> {
    const dto = await this.comps.publicGet(id);
    const comp = await this.comps.byId(dto.id);
    const active = await this.brackets.find({ competitionId: comp._id, status: 'active' }).sort({ categoryLabel: 1 }).exec();
    return (await this.withMatches(active)).map(({ b, ms }) => this.bracketDto(b, ms, comp, { hideResults: !comp.resultsPublished }));
  }

  private placesOf(b: CompetitionBracketDocument) {
    return (b.placements ?? [])
      .map((p) => ({ rank: p.rank, participant: this.participant(b.participants, new Types.ObjectId(p.registrationId))! }))
      .sort((x, y) => x.rank - y.rank || x.participant.athleteName.localeCompare(y.participant.athleteName));
  }

  async finalStandings(competitionId: Types.ObjectId): Promise<FinalStandingDto[]> {
    const active = await this.brackets.find({ competitionId, status: 'active' }).sort({ categoryLabel: 1 }).exec();
    return active.map((b) => ({ categoryId: String(b.categoryId), categoryLabel: b.categoryLabel, complete: b.complete, places: b.complete ? this.placesOf(b) : [] }));
  }

  async publicStandings(id: string): Promise<FinalStandingDto[]> {
    const dto = await this.comps.publicGet(id);
    const comp = await this.comps.byId(dto.id);
    return comp.resultsPublished ? this.finalStandings(comp._id) : [];
  }

  async standings(user: UserDocument, id: string): Promise<FinalStandingDto[]> {
    return this.finalStandings((await this.comps.owned(user, id))._id);
  }

  private async withContext(list: CompetitionMatchDocument[]): Promise<CompetitionMatchDto[]> {
    if (!list.length) return [];
    const [bs, cs] = await Promise.all([
      this.brackets.find({ _id: { $in: [...new Set(list.map((m) => String(m.bracketId)))] } }).exec(),
      this.competitions.find({ _id: { $in: [...new Set(list.map((m) => String(m.competitionId)))] } }).select({ title: 1 }).lean(),
    ]);
    return list.map((m) => {
      const b = bs.find((x) => x._id.equals(m.bracketId))!;
      const c = cs.find((x) => x._id.equals(m.competitionId))!;
      return { ...this.matchDto(m, b.participants), competitionId: String(m.competitionId), competitionTitle: c.title, categoryLabel: b.categoryLabel };
    });
  }

  /** Playable matches of the competitions the user referees. */
  async refereeing(user: UserDocument): Promise<CompetitionMatchDto[]> {
    const comps = await this.competitions.find({ 'referees.userId': user._id, status: { $in: [CompetitionStatus.BracketsGenerated, CompetitionStatus.InProgress] } }).select({ _id: 1 }).lean();
    if (!comps.length) return [];
    const ms = await this.matches
      .find({ competitionId: { $in: comps.map((c) => c._id) }, oneRegId: { $ne: null }, twoRegId: { $ne: null }, status: { $in: ['ready', 'submitted', 'confirmed'] }, $or: [{ refereeId: { $exists: false } }, { refereeId: user._id }] })
      .sort({ competitionId: 1, round: 1, number: 1 })
      .limit(300)
      .exec();
    return this.withContext(ms);
  }

  async mySchedule(user: UserDocument): Promise<CompetitionMatchDto[]> {
    const ids = (await this.regs.find({ $or: [{ athleteId: user._id }, { payerId: user._id }], status: 'registered' }).select({ _id: 1 }).lean()).map((r) => r._id);
    if (!ids.length) return [];
    const ms = await this.matches
      .find({ $or: [{ oneRegId: { $in: ids } }, { twoRegId: { $in: ids } }], status: { $ne: 'bye' } })
      .sort({ scheduledAt: 1, round: 1, number: 1 })
      .limit(300)
      .exec();
    const dtos = await this.withContext(ms);
    // Results stay hidden from athletes until published.
    const pub = new Map((await this.competitions.find({ _id: { $in: ms.map((m) => m.competitionId) } }).select({ resultsPublished: 1 }).lean()).map((c) => [String(c._id), c.resultsPublished]));
    return dtos.map((d, i) => (pub.get(d.competitionId) ? d : { ...this.matchDto(ms[i], {}, true), one: d.one, two: d.two, competitionId: d.competitionId, competitionTitle: d.competitionTitle, categoryLabel: d.categoryLabel }));
  }

  // ── results ────────────────────────────────────────────────────────────

  private async matchFor(user: UserDocument, matchId: string, opts: { organizerOnly?: boolean } = {}) {
    const m = isValidObjectId(matchId) ? await this.matches.findById(matchId).exec() : null;
    if (!m) throw matchNotFound();
    const comp = await this.comps.byId(String(m.competitionId));
    const a = actorOf(user);
    const organizer = a.admin || comp.ownerId.equals(user._id);
    const referee = comp.referees.some((r) => r.userId.equals(user._id)) && (!m.refereeId || m.refereeId.equals(user._id));
    if (!(organizer || (!opts.organizerOnly && referee))) throw matchNotFound();
    return { m, comp, a, organizer };
  }

  private assertDraw(bracket: CompetitionBracketDocument, comp: CompetitionDocument, input: MatchResultInput) {
    if (input.winner !== 'draw') return;
    if (bracket.format !== 'round_robin' || !comp.rules.allowDraw) throw new AppException('DRAW_NOT_ALLOWED', 'در این مسابقه تساوی مجاز نیست.', 400);
    if (input.scoreOne !== input.scoreTwo) throw new AppException('SCORE_MISMATCH', 'در تساوی امتیازها باید برابر باشند.', 400);
  }

  async submitResult(user: UserDocument, matchId: string, input: MatchResultInput, now = new Date()): Promise<MatchDto> {
    const { m, comp } = await this.matchFor(user, matchId);
    if (comp.status !== CompetitionStatus.InProgress) throw invalidState('نتیجه فقط پس از شروع مسابقه ثبت می‌شود.', 'COMPETITION_NOT_STARTED');
    if (!m.oneRegId || !m.twoRegId) throw invalidState('حریفان این مسابقه هنوز مشخص نشده‌اند.', 'MATCH_NOT_READY');
    const bracket = await this.brackets.findById(m.bracketId);
    if (!bracket) throw matchNotFound();
    this.assertDraw(bracket, comp, input);
    const winnerRegId = input.winner === 'one' ? m.oneRegId : input.winner === 'two' ? m.twoRegId : undefined;
    const isReferee = comp.referees.some((r) => r.userId.equals(user._id));
    const updated = await this.matches.findOneAndUpdate(
      { _id: m._id, status: { $in: ['ready', 'submitted'] } },
      {
        $set: {
          status: 'submitted',
          winner: input.winner,
          scoreOne: input.scoreOne,
          scoreTwo: input.scoreTwo,
          ...(input.technicalOne !== undefined ? { technicalOne: input.technicalOne } : {}),
          ...(input.technicalTwo !== undefined ? { technicalTwo: input.technicalTwo } : {}),
          ...(winnerRegId ? { winnerRegId } : {}),
          submittedAt: now,
          submittedBy: user._id,
          ...(isReferee && !m.refereeId ? { refereeId: user._id } : {}),
        },
        ...(winnerRegId ? {} : { $unset: { winnerRegId: '' } }),
      },
      { returnDocument: 'after' },
    );
    if (!updated) throw invalidState('نتیجهٔ رسمی این مسابقه قبلاً تأیید شده است.', 'MATCH_ALREADY_CONFIRMED');
    return this.matchDto(updated, bracket.participants);
  }

  /** Official confirmation: the only trigger of advancement and standings. Exactly one request wins the transition. */
  async confirmResult(user: UserDocument, matchId: string, now = new Date()): Promise<MatchDto> {
    const { m, comp } = await this.matchFor(user, matchId);
    if (comp.status !== CompetitionStatus.InProgress) throw invalidState('نتیجه فقط پس از شروع مسابقه تأیید می‌شود.', 'COMPETITION_NOT_STARTED');
    const confirmed = await this.matches.findOneAndUpdate({ _id: m._id, status: 'submitted' }, { $set: { status: 'confirmed', confirmedAt: now, confirmedBy: user._id } }, { returnDocument: 'after' });
    if (!confirmed) throw invalidState(m.status === 'confirmed' ? 'نتیجهٔ این مسابقه قبلاً تأیید شده است.' : 'ابتدا نتیجه باید ثبت شود.', m.status === 'confirmed' ? 'MATCH_ALREADY_CONFIRMED' : 'RESULT_NOT_SUBMITTED');
    await this.advance(confirmed);
    if (comp.rules.autoPublishResults && !comp.resultsPublished) await this.competitions.updateOne({ _id: comp._id }, { $set: { resultsPublished: true } });
    await this.afterConfirm(confirmed, comp, now);
    const bracket = (await this.brackets.findById(confirmed.bracketId))!;
    return this.matchDto((await this.matches.findById(confirmed._id))!, bracket.participants);
  }

  /** Writes the winner into the next match once (guarded by the empty slot) and marks the match advanced. */
  async advance(m: CompetitionMatchDocument): Promise<void> {
    if (m.next && m.winnerRegId) {
      const slot = m.next.slot === 1 ? 'oneRegId' : 'twoRegId';
      const where = { bracketId: m.bracketId, round: m.next.round, number: m.next.number };
      await this.matches.updateOne({ ...where, [slot]: null }, { $set: { [slot]: m.winnerRegId } });
      await this.matches.updateOne({ ...where, status: 'pending', oneRegId: { $ne: null }, twoRegId: { $ne: null } }, { $set: { status: 'ready' } });
    }
    await this.matches.updateOne({ _id: m._id }, { $set: { advanced: true } });
  }

  /** Bracket completion, placements, card results and the competition's own completion. */
  private async afterConfirm(m: CompetitionMatchDocument, comp: CompetitionDocument, now: Date) {
    const bracket = await this.brackets.findById(m.bracketId);
    if (!bracket) return;
    const ms = await this.matches.find({ bracketId: bracket._id }).exec();
    if (ms.some((x) => !['confirmed', 'bye'].includes(x.status))) return;
    const flipped = await this.brackets.findOneAndUpdate({ _id: bracket._id, complete: false }, { $set: { complete: true } }, { returnDocument: 'after' });
    if (!flipped) return;
    await this.recomputePlacements(flipped, ms, comp);
    const open = await this.brackets.countDocuments({ competitionId: comp._id, status: 'active', complete: false });
    if (!open) {
      const done = await this.comps.markFinished(comp._id, now);
      if (done) {
        await this.comps.record({ id: '', role: 'system' }, 'competition.finish', comp.id, { status: { before: 'in_progress', after: 'finished' } });
        this.comps.notify([comp.ownerId], 'Status', `همهٔ جدول‌های «${comp.title}» کامل شد و مسابقه پایان یافت.`, '/club/competitions', { competitionId: comp.id });
      }
    }
  }

  private async recomputePlacements(b: CompetitionBracketDocument, ms: CompetitionMatchDocument[], comp: Pick<Competition, 'rules'>) {
    let placements: { registrationId: string; rank: number }[];
    let standings: unknown;
    if (b.format === 'round_robin') {
      const rows = this.standingsOf(b, ms, comp);
      placements = rows.map((r) => ({ registrationId: r.participant.registrationId, rank: r.rank }));
      standings = rows;
    } else {
      const ranks = eliminationPlacements(
        { rounds: b.rounds },
        ms.map((m) => ({ round: m.round, one: m.oneRegId ? String(m.oneRegId) : undefined, two: m.twoRegId ? String(m.twoRegId) : undefined, winner: m.winnerRegId ? String(m.winnerRegId) : null, bye: m.bye })),
      );
      placements = [...ranks].map(([registrationId, rank]) => ({ registrationId, rank }));
    }
    await this.brackets.updateOne({ _id: b._id }, { $set: { placements, ...(standings ? { standings } : {}) } });
    for (const p of placements) {
      await this.cards.setResult(new Types.ObjectId(p.registrationId), p.rank);
      const reg = await this.regs.findById(p.registrationId).select({ payerId: 1, athleteName: 1 }).lean();
      if (reg) this.comps.notify([reg.payerId], 'Result', `نتیجهٔ «${reg.athleteName}» در «${b.categoryLabel}»: ${rankLabel(p.rank)}.`, '/competitions/cards', { registrationId: p.registrationId });
    }
  }

  /** Authorized correction of a confirmed result (organizer or super admin). Blocked once the winner played on. */
  async correct(user: UserDocument, matchId: string, input: MatchResultInput & { reason: string }, now = new Date()): Promise<MatchDto> {
    const { m, comp, a } = await this.matchFor(user, matchId, { organizerOnly: true });
    if (m.status !== 'confirmed') throw invalidState('فقط نتیجهٔ تأییدشده با گردش اصلاح تغییر می‌کند.', 'MATCH_NOT_CONFIRMED');
    if (comp.status === CompetitionStatus.Finished && !a.admin) throw new AppException('ADMIN_APPROVAL_REQUIRED', 'اصلاح نتیجه پس از پایان مسابقه نیازمند تأیید مدیر کل است.', 403);
    if (!oneOf(comp.status, CompetitionStatus.InProgress, CompetitionStatus.Finished)) throw invalidState('مسابقه در این وضعیت قابل اصلاح نیست.', 'INVALID_STATE');
    const bracket = (await this.brackets.findById(m.bracketId))!;
    this.assertDraw(bracket, comp, input);
    const newWinner = input.winner === 'one' ? m.oneRegId : input.winner === 'two' ? m.twoRegId : null;
    const winnerChanged = String(newWinner ?? '') !== String(m.winnerRegId ?? '');
    let nextMatch: CompetitionMatchDocument | null = null;
    if (m.next && winnerChanged) {
      nextMatch = await this.matches.findOne({ bracketId: m.bracketId, round: m.next.round, number: m.next.number });
      if (nextMatch && RESULT_STATUSES.includes(nextMatch.status)) throw invalidState('برنده در دور بعد بازی کرده است؛ ابتدا نتیجهٔ دور بعد باید اصلاح شود.', 'CORRECTION_BLOCKED');
    }
    const before = { winner: m.winner, scoreOne: m.scoreOne, scoreTwo: m.scoreTwo, technicalOne: m.technicalOne, technicalTwo: m.technicalTwo };
    const updated = await this.matches.findOneAndUpdate(
      { _id: m._id, status: 'confirmed', ...(m.winnerRegId ? { winnerRegId: m.winnerRegId } : { winnerRegId: { $exists: false } }) },
      {
        $set: { winner: input.winner, scoreOne: input.scoreOne, scoreTwo: input.scoreTwo, technicalOne: input.technicalOne, technicalTwo: input.technicalTwo, ...(newWinner ? { winnerRegId: newWinner } : {}) },
        ...(newWinner ? {} : { $unset: { winnerRegId: '' } }),
        $push: { corrections: { at: now, by: user._id, reason: input.reason, before } },
      },
      { returnDocument: 'after' },
    );
    if (!updated) throw invalidState('نتیجه همزمان تغییر کرد. دوباره تلاش کنید.', 'CORRECTION_CONFLICT');
    if (m.next && winnerChanged && newWinner) {
      const slot = m.next.slot === 1 ? 'oneRegId' : 'twoRegId';
      // Re-check under the update filter: the next match must still have no official or submitted result.
      const swapped = await this.matches.updateOne({ bracketId: m.bracketId, round: m.next.round, number: m.next.number, status: { $nin: RESULT_STATUSES } }, { $set: { [slot]: newWinner } });
      if (!swapped.matchedCount) {
        await this.matches.updateOne({ _id: m._id }, { $set: { winner: before.winner, scoreOne: before.scoreOne, scoreTwo: before.scoreTwo, winnerRegId: m.winnerRegId } });
        throw invalidState('برنده در دور بعد بازی کرده است؛ ابتدا نتیجهٔ دور بعد باید اصلاح شود.', 'CORRECTION_BLOCKED');
      }
    }
    if (bracket.complete) {
      const ms = await this.matches.find({ bracketId: bracket._id }).exec();
      await this.recomputePlacements(bracket, ms, comp);
    }
    await this.comps.record(a, 'match.correct', comp.id, {
      match: { before: m.id, after: m.id },
      result: { before, after: { winner: input.winner, scoreOne: input.scoreOne, scoreTwo: input.scoreTwo } },
      reason: { before: null, after: input.reason },
    });
    return this.matchDto(updated, bracket.participants);
  }

  async schedule(user: UserDocument, competitionId: string, matchId: string, input: { court?: string; scheduledAt?: string; refereeId?: string }): Promise<MatchDto> {
    const comp = await this.comps.owned(user, competitionId);
    const m = isValidObjectId(matchId) ? await this.matches.findOne({ _id: matchId, competitionId: comp._id }) : null;
    if (!m) throw matchNotFound();
    if (m.status === 'confirmed' || m.status === 'bye') throw invalidState('این مسابقه قابل برنامه‌ریزی نیست.', 'INVALID_STATE');
    const set: Record<string, unknown> = {};
    if (input.court !== undefined) set.court = input.court;
    if (input.scheduledAt !== undefined) set.scheduledAt = new Date(input.scheduledAt);
    if (input.refereeId !== undefined) {
      if (!isValidObjectId(input.refereeId) || !comp.referees.some((r) => r.userId.equals(input.refereeId!))) throw new AppException('REFEREE_NOT_FOUND', 'داور انتخاب‌شده برای این مسابقه تعریف نشده است.', 404);
      set.refereeId = new Types.ObjectId(input.refereeId);
    }
    const updated = await this.matches.findOneAndUpdate({ _id: m._id, status: { $nin: ['confirmed', 'bye'] } }, { $set: set }, { returnDocument: 'after' });
    if (!updated) throw invalidState('این مسابقه قابل برنامه‌ریزی نیست.', 'INVALID_STATE');
    const bracket = (await this.brackets.findById(m.bracketId))!;
    return this.matchDto(updated, bracket.participants);
  }

  /** Confirmed matches whose winner was not written into the next match (a crash in between). */
  async repairAdvancement(): Promise<number> {
    const stuck = await this.matches.find({ status: 'confirmed', advanced: false }).limit(200).exec();
    for (const m of stuck) {
      await this.advance(m);
      const comp = await this.competitions.findById(m.competitionId);
      if (comp) await this.afterConfirm(m, comp, new Date());
    }
    return stuck.length;
  }
}
