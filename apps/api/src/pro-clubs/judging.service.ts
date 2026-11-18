import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type Model, Types, isValidObjectId } from 'mongoose';
import type { ClubReviewInput, JudgeInput, JudgePatch } from '@seko/shared';
import { z } from 'zod';
import { ClubEvents, ClubMembership, type ClubAppealEvent, type ClubMembershipDocument } from './membership.schema.js';
import { ClubJudge, type ClubJudgeDocument, toJudgeDto } from './judge.schema.js';
import { MembershipsService, invalidStatus } from './memberships.service.js';
import type { ProClubDocument } from './pro-club.schema.js';
import type { UserDocument } from '../users/user.schema.js';
import { AppException } from '../common/errors.js';

type Outcome = 'approved' | 'rejected' | 'correction_required';
type Evaluation = NonNullable<ClubMembershipDocument['judging']>['judges'][number]['evaluation'];

const judgeNotFound = () => new AppException('JUDGE_NOT_FOUND', 'داور یافت نشد.', 404);
const appealNotAllowed = () => new AppException('APPEAL_NOT_ALLOWED', 'ثبت اعتراض برای این درخواست ممکن نیست یا قبلاً ثبت شده است.', 409);
const appealNotPending = () => new AppException('APPEAL_NOT_PENDING', 'اعتراضی در انتظار بررسی نیست.', 409);

/** Majority of the three admin-approved evaluations; a split vote asks the member to correct the video. */
export function panelOutcome(decisions: ('approve' | 'reject' | 'correction')[]): Outcome {
  const n = (d: string) => decisions.filter((x) => x === d).length;
  if (n('approve') >= 2) return 'approved';
  if (n('reject') >= 2) return 'rejected';
  return 'correction_required';
}

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : undefined);

/** Judges list, the three-judge panel on a submission, and student appeals. */
@Injectable()
export class JudgingService {
  constructor(
    @InjectModel(ClubJudge.name) private readonly judges: Model<ClubJudge>,
    @InjectModel(ClubMembership.name) private readonly memberships: Model<ClubMembership>,
    private readonly service: MembershipsService,
    private readonly events: EventEmitter2,
  ) {}

  // ── judges list ────────────────────────────────────────────────────────

  async listJudges() {
    return (await this.judges.find().sort({ createdAt: 1, _id: 1 }).exec()).map(toJudgeDto);
  }

  async createJudge(admin: UserDocument, input: z.infer<typeof JudgeInput>) {
    return toJudgeDto(await this.judges.create({ name: input.name, active: true, createdBy: admin._id }));
  }

  async updateJudge(id: string, patch: z.infer<typeof JudgePatch>) {
    const j = isValidObjectId(id) ? await this.judges.findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after' }).exec() : null;
    if (!j) throw judgeNotFound();
    return toJudgeDto(j);
  }

  // ── panel ──────────────────────────────────────────────────────────────

  /** Puts exactly three active judges on a submission under review; locked once any evaluation exists. */
  async assign(id: string, admin: UserDocument, judgeIds: string[]) {
    const m = await this.service.findById(id);
    if (m.status !== 'under_review') throw invalidStatus();
    const found = judgeIds.every(isValidObjectId) ? await this.judges.find({ _id: { $in: judgeIds } }).exec() : [];
    if (found.length !== judgeIds.length) throw judgeNotFound();
    if (found.some((j) => !j.active)) throw new AppException('JUDGE_INACTIVE', 'یکی از داوران انتخاب‌شده غیرفعال است.', 409);
    const byId = new Map(found.map((j) => [j.id as string, j]));
    const now = new Date();
    const updated = await this.memberships
      .findOneAndUpdate(
        { _id: m._id, status: 'under_review', 'judging.judges': { $not: { $elemMatch: { evaluation: { $exists: true } } } } },
        {
          $set: {
            judging: {
              assignedBy: admin._id,
              assignedAt: now,
              judges: judgeIds.map((jid) => ({ judgeId: new Types.ObjectId(jid), name: byId.get(jid)!.name })),
            },
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) {
      const cur = await this.service.findById(id);
      if (cur.status !== 'under_review') throw invalidStatus();
      throw new AppException('PANEL_LOCKED', 'ارزیابی داوران آغاز شده و فهرست داوران دیگر تغییر نمی‌کند.', 409);
    }
    return this.service.detail(id);
  }

  /** The admin records a judge's evaluation (decision, scores, feedback). Redoing it clears a rejected approval. */
  async evaluate(id: string, judgeId: string, admin: UserDocument, input: ClubReviewInput) {
    const m = await this.service.findById(id);
    const judge = this.onPanel(m, judgeId);
    const evaluation = { decision: input.decision, scores: input.scores, feedback: input.feedback, by: admin._id, at: new Date() };
    const updated = await this.memberships
      .findOneAndUpdate(
        { _id: m._id, status: 'under_review', 'judging.judges': { $elemMatch: { judgeId: judge.judgeId, 'approval.status': { $ne: 'approved' } } } },
        { $set: { 'judging.judges.$.evaluation': evaluation }, $unset: { 'judging.judges.$.approval': 1 } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) throw invalidStatus();
    return this.service.detail(id);
  }

  /** The admin approves or rejects one judge's evaluation. When all three are approved the outcome is decided. */
  async approve(id: string, judgeId: string, admin: UserDocument, input: { decision: 'approve' | 'reject'; note?: string }) {
    const m = await this.service.findById(id);
    const judge = this.onPanel(m, judgeId);
    const approval = {
      status: input.decision === 'approve' ? 'approved' : 'rejected',
      ...(input.note ? { note: input.note } : {}),
      by: admin._id,
      at: new Date(),
    };
    const updated = await this.memberships
      .findOneAndUpdate(
        { _id: m._id, status: 'under_review', 'judging.judges': { $elemMatch: { judgeId: judge.judgeId, evaluation: { $exists: true }, approval: { $exists: false } } } },
        { $set: { 'judging.judges.$.approval': approval } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) throw invalidStatus();
    const judges = updated.judging!.judges;
    if (judges.length === 3 && judges.every((j) => j.approval?.status === 'approved')) await this.decide(updated, admin);
    return this.service.detail(id);
  }

  private onPanel(m: ClubMembershipDocument, judgeId: string) {
    const j = m.judging?.judges.find((x) => String(x.judgeId) === judgeId);
    if (!j) throw new AppException('JUDGE_NOT_ON_PANEL', 'این داور در هیئت داوران این ویدیو نیست.', 404);
    return j;
  }

  private async decide(m: ClubMembershipDocument, admin: UserDocument) {
    const evals = m.judging!.judges.map((j) => j.evaluation as NonNullable<Evaluation>);
    const outcome = panelOutcome(evals.map((e) => e.decision));
    const status = outcome;
    const decision = outcome === 'approved' ? 'approve' : outcome === 'rejected' ? 'reject' : 'correction';
    const pick = evals.filter((e) => (outcome === 'approved' ? e.decision === 'approve' : e.decision !== 'approve'));
    const feedback = [...new Set(pick.map((e) => e.feedback).filter((f): f is string => !!f))].join('\n').slice(0, 1000) || undefined;
    const crit = (k: 'angle' | 'stability' | 'unassisted') => avg(evals.map((e) => e.scores?.[k]).filter((v): v is number => typeof v === 'number'));
    const scores = Object.fromEntries((['angle', 'stability', 'unassisted'] as const).map((k) => [k, crit(k)]).filter(([, v]) => v !== undefined));
    const now = new Date();
    try {
      await this.service.transition(
        m,
        ['under_review'],
        {
          $set: {
            status,
            review: { decision, ...(Object.keys(scores).length ? { scores } : {}), ...(feedback ? { feedback } : {}), by: admin._id, at: now },
            'judging.outcome': outcome,
            'judging.decidedAt': now,
          },
          $push: { history: { status, at: now, note: feedback ?? 'نتیجهٔ هیئت داوران' } },
        },
        { 'judging.outcome': { $exists: false } },
      );
    } catch (e) {
      if (!(e instanceof AppException) || e.getStatus() !== 409) throw e; // another request already decided
    }
  }

  // ── appeals ────────────────────────────────────────────────────────────

  /** One appeal per attempt, only while the membership is rejected. */
  async fileAppeal(user: UserDocument, club: ProClubDocument, reason: string) {
    const m = await this.service.findMine(user, club);
    if (!m) throw appealNotAllowed();
    let updated: ClubMembershipDocument;
    try {
      updated = await this.service.transition(
        m,
        ['rejected'],
        { $set: { appeal: { status: 'pending', reason, filedAt: new Date() } } },
        { appeal: { $exists: false }, 'submissions.0': { $exists: true } },
      );
    } catch {
      throw appealNotAllowed();
    }
    const event: ClubAppealEvent = { membershipId: updated.id, userId: String(updated.userId), clubId: String(updated.clubId) };
    this.events.emit(ClubEvents.AppealFiled, event);
    return updated;
  }

  /**
   * Upheld → the membership becomes approved (certificate can be issued). Denied → back to `video_pending` with exactly
   * one more upload (`extraSubmission: available`).
   */
  async decideAppeal(id: string, admin: UserDocument, input: { decision: 'uphold' | 'deny'; note?: string }) {
    const m = await this.service.findById(id);
    const now = new Date();
    const upheld = input.decision === 'uphold';
    const status = upheld ? 'approved' : 'video_pending';
    try {
      await this.service.transition(
        m,
        ['rejected'],
        {
          $set: {
            status,
            'appeal.status': upheld ? 'upheld' : 'denied',
            'appeal.decidedAt': now,
            'appeal.decidedBy': admin._id,
            ...(input.note ? { 'appeal.decisionNote': input.note } : {}),
            ...(upheld ? {} : { extraSubmission: 'available' }),
          },
          $push: {
            history: {
              status,
              at: now,
              note: upheld ? 'اعتراض پذیرفته شد' : 'اعتراض رد شد؛ یک بار دیگر می‌توانید ویدیو بارگذاری کنید',
            },
          },
        },
        { 'appeal.status': 'pending' },
        false, // the appeal notification below replaces the generic status notice
      );
    } catch {
      throw appealNotPending();
    }
    const event: ClubAppealEvent = {
      membershipId: id,
      userId: String(m.userId),
      clubId: String(m.clubId),
      decision: upheld ? 'upheld' : 'denied',
      note: input.note,
    };
    this.events.emit(ClubEvents.AppealDecided, event);
    return this.service.detail(id);
  }
}

export type { ClubJudgeDocument };
