import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type QueryFilter, type Model, type UpdateQuery, Types, isValidObjectId } from 'mongoose';
import type { ClubReviewInput, ClubStatus } from '@seko/shared';
import { ClubEvents, ClubMembership, ClubMembershipDocument, type ClubMembershipStatusChangedEvent } from './membership.schema.js';
import { ProClub, ProClubDocument } from './pro-club.schema.js';
import { PaymentsService } from '../payments/payments.service.js';
import type { PaymentDocument } from '../payments/payment.schema.js';
import { WalletService } from '../wallet/wallet.service.js';
import { ReferenceService } from '../reference/reference.service.js';
import { FilesService } from '../files/files.service.js';
import { toFileDto } from '../files/file.schema.js';
import { UsersService } from '../users/users.service.js';
import type { UserDocument } from '../users/user.schema.js';
import { AppException } from '../common/errors.js';
import { ConsentService } from '../consent/consent.module.js';

const DAY = 86_400_000;

export const membershipNotFound = () => new AppException('MEMBERSHIP_NOT_FOUND', 'عضویتی در این کلوب ثبت نشده است.', 404);
export const invalidStatus = () =>
  new AppException('INVALID_CLUB_STATUS', 'این کار در وضعیت فعلی عضویت ممکن نیست. صفحه را تازه کنید.', 409);

type ClubLike = Pick<ProClubDocument, 'id' | 'slug' | 'title'>;

export function toMembershipDto(m: ClubMembershipDocument, club: ClubLike, ref: ReferenceService) {
  const last = m.submissions.at(-1);
  return {
    id: m.id as string,
    clubId: club.id as string,
    clubSlug: club.slug,
    clubTitle: club.title,
    status: m.status,
    disciplineId: m.disciplineId,
    disciplineName: ref.disciplineName(m.disciplineId) ?? m.disciplineId,
    holderName: m.holderName,
    ...(m.payment?.trackId
      ? {
          payment: {
            amount: m.payment.amount,
            trackId: m.payment.trackId,
            status: m.payment.status,
            refNumber: m.payment.refNumber,
            paidAt: m.payment.paidAt,
          },
        }
      : {}),
    ...(last ? { video: { fileId: String(last.fileId), submittedAt: last.submittedAt } } : {}),
    submissionCount: m.submissions.length,
    reviewDueAt: m.reviewDueAt,
    ...(m.review?.decision
      ? { review: { decision: m.review.decision, scores: m.review.scores, feedback: m.review.feedback, at: m.review.at } }
      : {}),
    /** The student may file an appeal: rejected, and none filed yet in this attempt. */
    canAppeal: m.status === 'rejected' && !m.appeal && m.submissions.length > 0,
    ...(m.appeal
      ? {
          appeal: {
            status: m.appeal.status,
            reason: m.appeal.reason,
            filedAt: m.appeal.filedAt,
            decidedAt: m.appeal.decidedAt,
            decisionNote: m.appeal.decisionNote,
          },
        }
      : {}),
    ...(m.extraSubmission ? { extraSubmission: m.extraSubmission } : {}),
    certificateCode: m.certificateCode,
    history: m.history.map((h) => ({ status: h.status, at: h.at, note: h.note })),
    updatedAt: m.updatedAt,
  };
}

@Injectable()
export class MembershipsService {
  constructor(
    @InjectModel(ClubMembership.name) private readonly memberships: Model<ClubMembership>,
    @InjectModel(ProClub.name) private readonly clubs: Model<ProClub>,
    private readonly payments: PaymentsService,
    private readonly wallet: WalletService,
    private readonly ref: ReferenceService,
    private readonly files: FilesService,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
    private readonly consent: ConsentService,
  ) {}

  dto(m: ClubMembershipDocument, club: ClubLike) {
    return toMembershipDto(m, club, this.ref);
  }

  findMine(user: UserDocument, club: ProClubDocument) {
    return this.memberships.findOne({ userId: user._id, clubId: club._id }).exec();
  }

  private async requireMine(user: UserDocument, club: ProClubDocument) {
    const m = await this.findMine(user, club);
    if (!m) throw membershipNotFound();
    return m;
  }

  async join(user: UserDocument, club: ProClubDocument, input: { disciplineId: string; firstName?: string; lastName?: string }) {
    if (!this.ref.isValidDiscipline(input.disciplineId)) {
      throw new AppException('INVALID_DISCIPLINE', 'رشتهٔ ورزشی انتخاب‌شده معتبر نیست.', 400);
    }
    const existing = await this.findMine(user, club);
    if (existing && existing.status !== 'rejected') throw alreadyMember();
    if (existing?.appeal?.status === 'pending') {
      throw new AppException('APPEAL_PENDING', 'اعتراض شما در حال بررسی است؛ تا اعلام نتیجه ثبت‌نام دوباره ممکن نیست.', 409);
    }
    const first = input.firstName ?? user.firstName;
    const last = input.lastName ?? user.lastName;
    const holderName = first && last ? `${first} ${last}` : existing?.holderName;
    if (!holderName) throw new AppException('NAME_REQUIRED', 'نام و نام خانوادگی برای درج در گواهی لازم است.', 400);
    const entry = { status: 'registered' as const, at: new Date() };

    if (existing) {
      // A rejected attempt is closed; joining again starts a fresh attempt (and a fresh payment).
      return this.transition(existing, ['rejected'], {
        $set: { status: 'registered', disciplineId: input.disciplineId, holderName, submissions: [] },
        $unset: { payment: 1, review: 1, reviewDueAt: 1, judging: 1, appeal: 1, extraSubmission: 1 },
        $push: { history: entry },
      }, { 'appeal.status': { $ne: 'pending' } });
    }
    try {
      const m = await this.memberships.create({
        userId: user._id,
        clubId: club._id,
        status: 'registered',
        disciplineId: input.disciplineId,
        holderName,
        history: [entry],
      });
      this.emit(m);
      return m;
    } catch (e) {
      if ((e as { code?: number }).code === 11000) throw alreadyMember();
      throw e;
    }
  }

  async startPayment(user: UserDocument, club: ProClubDocument) {
    const m = await this.requireMine(user, club);
    if (m.status !== 'registered' && m.status !== 'payment_pending') throw invalidStatus();
    const now = new Date();
    if (club.fee === 0) {
      const done = await this.transition(m, [m.status], {
        $set: { status: 'video_pending', payment: { amount: 0, trackId: 'free', status: 'paid', paidAt: now } },
        $push: { history: { $each: this.entries(m.status, ['payment_pending', 'payment_completed', 'video_pending'], now) } },
      });
      return { membership: done, amount: 0 };
    }
    // The shared payments module (purpose club_fee) owns the gateway; its handler advances this membership.
    const title = `حق عضویت ${club.title}`;
    // Joining again after a rejection is a new attempt and needs a new approval.
    const attempt = m.history.filter((h) => h.status === 'registered').length;
    const { paymentId, redirectUrl, payment } = await this.consent.guard(
      user,
      { kind: 'club', key: `${m.id}:${attempt}`, title, amount: club.fee, link: `/professional-clubs/${club.slug}` },
      () => this.payments.start(user, { purpose: 'club_fee', amount: club.fee, refId: m.id, clubSlug: club.slug, description: title }),
    );
    const trackId = payment.trackId!;
    const updated = await this.transition(m, [m.status], {
      $set: { status: 'payment_pending', payment: { amount: club.fee, trackId, status: 'pending' } },
      $push: { history: { $each: this.entries(m.status, ['payment_pending'], now) } },
    });
    // `payUrl` is kept for the old contract; it is the same gateway page as `redirectUrl`.
    return { membership: updated, amount: club.fee, trackId, paymentId, redirectUrl, payUrl: redirectUrl };
  }

  /**
   * Optional client-side confirmation (the gateway callback already does this): verifies the caller's own
   * payment through PaymentsService and returns the membership, or 402 if the gateway reports it unpaid.
   */
  async verifyPayment(user: UserDocument, club: ProClubDocument, trackId: string) {
    const m = await this.requireMine(user, club);
    if (m.payment?.status === 'paid' && m.payment.trackId === trackId) return m;
    if (m.status !== 'payment_pending') throw invalidStatus();
    if (m.payment?.trackId !== trackId) throw new AppException('PAYMENT_MISMATCH', 'این پرداخت متعلق به عضویت شما نیست.', 400);
    await this.payments.handleCallback(trackId);
    const after = await this.requireMine(user, club);
    if (after.payment?.status === 'paid' && after.payment.trackId === trackId) return after;
    throw new AppException('PAYMENT_FAILED', 'پرداخت ناموفق بود. دوباره تلاش کنید.', 402);
  }

  /**
   * Payment handler for purpose `club_fee` (idempotent). Advances to payment_completed → video_pending when the paid
   * trackId is the membership's current pending one, or when that payment had expired and the membership went back to
   * `registered` without starting a new one (the amount actually paid is kept, even if the club fee changed since).
   * Money for a superseded attempt is never lost: it is refunded to the payer's wallet.
   */
  async onPaymentPaid(p: PaymentDocument) {
    const m = p.refId && isValidObjectId(p.refId) ? await this.memberships.findById(p.refId).exec() : null;
    if (!m) return;
    if (m.payment?.trackId === p.trackId && m.payment?.status === 'paid') return;
    const now = new Date();
    const advanced = await this.transition(
      m,
      ['payment_pending', 'registered'],
      {
        $set: {
          status: 'video_pending',
          payment: { amount: p.amount, trackId: p.trackId!, status: 'paid', refNumber: p.refNumber, paidAt: now },
        },
        $push: { history: { $each: [{ status: 'payment_completed', at: now }, { status: 'video_pending', at: now }] } },
      },
      {
        $or: [
          { status: 'payment_pending', 'payment.trackId': p.trackId, 'payment.status': 'pending' },
          { status: 'registered', payment: { $exists: false } },
        ],
      },
    ).catch((e: unknown) => {
      // Only «the membership moved on» means a superseded payment; a database error must be retried, not refunded.
      if (e instanceof AppException) return null;
      throw e;
    });
    if (advanced) return;
    const current = await this.memberships.findById(m._id).exec();
    if (current?.payment?.trackId === p.trackId && current?.payment?.status === 'paid') return;
    await this.wallet.credit(p.userId, p.amount, {
      kind: 'refund',
      description: 'بازگشت وجه پرداخت تکراری عضویت کلوب',
      idempotencyKey: `payment-refund:${p.id}`,
      ref: { type: 'payment', id: p.id },
    });
  }

  /**
   * Expiry handler for purpose `club_fee`: a membership still waiting on this payment goes back to `registered`, so
   * the member can start a fresh payment. A membership already on a newer attempt is left alone.
   */
  async onPaymentExpired(p: PaymentDocument) {
    const m = p.refId && isValidObjectId(p.refId) ? await this.memberships.findById(p.refId).exec() : null;
    if (!m) return;
    const now = new Date();
    await this.transition(
      m,
      ['payment_pending'],
      { $set: { status: 'registered' }, $unset: { payment: 1 }, $push: { history: { status: 'registered', at: now, note: 'مهلت پرداخت تمام شد' } } },
      { 'payment.trackId': p.trackId, 'payment.status': 'pending' },
    ).catch(() => null);
  }

  async submitVideo(user: UserDocument, club: ProClubDocument, fileId: string) {
    const m = await this.requireMine(user, club);
    if (m.status !== 'video_pending' && m.status !== 'correction_required') throw invalidStatus();
    const [file] = await this.files.findMany([fileId]);
    if (!file || file.kind !== 'video' || !file.ownerId.equals(user._id)) {
      throw new AppException('VIDEO_REQUIRED', 'ویدئوی بارگذاری‌شده معتبر نیست. دوباره بارگذاری کنید.', 400);
    }
    const now = new Date();
    // After a denied appeal the one extra upload is spent here, in the same atomic update as the status change.
    const spendsExtra = m.status === 'video_pending' && m.extraSubmission === 'available';
    return this.transition(m, [m.status], {
      $set: {
        status: 'under_review',
        reviewDueAt: new Date(now.getTime() + club.reviewDays * DAY),
        ...(spendsExtra ? { extraSubmission: 'used' } : {}),
      },
      $unset: { review: 1, judging: 1 },
      $push: { submissions: { fileId: file._id, submittedAt: now }, history: { status: 'under_review', at: now } },
    });
  }

  // ── admin ──────────────────────────────────────────────────────────────

  async list(q: { status?: ClubStatus; appeal?: 'pending' | 'upheld' | 'denied'; clubId?: string; page: number; limit: number }) {
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status;
    if (q.appeal) filter['appeal.status'] = q.appeal;
    if (q.clubId) filter.clubId = isValidObjectId(q.clubId) ? new Types.ObjectId(q.clubId) : null;
    const [items, total] = await Promise.all([
      this.memberships.find(filter).sort({ updatedAt: 1 }).skip((q.page - 1) * q.limit).limit(q.limit).exec(),
      this.memberships.countDocuments(filter),
    ]);
    const clubs = await this.clubsById(items.map((m) => m.clubId));
    return { items: items.map((m) => this.dto(m, clubs.get(String(m.clubId))!)), total, page: q.page, limit: q.limit };
  }

  async findById(id: string): Promise<ClubMembershipDocument> {
    const m = isValidObjectId(id) ? await this.memberships.findById(id).exec() : null;
    if (!m) throw membershipNotFound();
    return m;
  }

  async detail(id: string) {
    const m = await this.findById(id);
    const [clubs, owner, files] = await Promise.all([
      this.clubsById([m.clubId]),
      this.users.findById(m.userId),
      this.files.findMany(m.submissions.map((s) => String(s.fileId))),
    ]);
    const lastId = String(m.submissions.at(-1)?.fileId ?? '');
    const video = files.find((f) => f.id === lastId);
    const base = this.dto(m, clubs.get(String(m.clubId))!);
    return {
      ...base,
      ...(base.appeal && m.appeal?.decidedBy ? { appeal: { ...base.appeal, decidedBy: String(m.appeal.decidedBy) } } : {}),
      mobile: owner?.mobile,
      videoFile: video ? toFileDto(video) : undefined,
      ...(m.judging ? { judging: toJudgingDto(m.judging) } : {}),
    };
  }

  /** Direct single-admin decision: only for memberships without a judges panel (the pre-p28 flow). */
  async review(id: string, admin: UserDocument, input: ClubReviewInput) {
    const m = await this.findById(id);
    if (m.status !== 'under_review') throw invalidStatus();
    if (m.judging?.judges?.length) throw panelInProgress();
    const status: ClubStatus = input.decision === 'approve' ? 'approved' : input.decision === 'reject' ? 'rejected' : 'correction_required';
    const now = new Date();
    const updated = await this.transition(m, ['under_review'], {
      $set: { status, review: { decision: input.decision, scores: input.scores, feedback: input.feedback, by: admin._id, at: now } },
      $push: { history: { status, at: now, note: input.feedback } },
    }, { 'judging.judges.0': { $exists: false } });
    const clubs = await this.clubsById([m.clubId]);
    return this.dto(updated, clubs.get(String(m.clubId))!);
  }

  /** Atomically applies `update` iff the membership is still in one of `from`; otherwise 409. */
  async transition(
    m: ClubMembershipDocument,
    from: ClubStatus[],
    update: UpdateQuery<ClubMembership>,
    where: QueryFilter<ClubMembership> = {},
    notify = true,
  ) {
    const updated = await this.memberships
      .findOneAndUpdate({ ...where, _id: m._id, status: { $in: from } }, update, { returnDocument: 'after' })
      .exec();
    if (!updated) throw invalidStatus();
    if (notify && updated.status !== m.status) this.emit(updated);
    return updated;
  }

  async clubsById(ids: Types.ObjectId[]) {
    const clubs = await this.clubs.find({ _id: { $in: ids } }).exec();
    return new Map(clubs.map((c) => [c.id as string, c]));
  }

  private entries(current: ClubStatus, next: ClubStatus[], at: Date) {
    return next.filter((s, i) => i > 0 || s !== current).map((status) => ({ status, at }));
  }

  private emit(m: ClubMembershipDocument) {
    const event: ClubMembershipStatusChangedEvent = {
      membershipId: m.id,
      userId: String(m.userId),
      clubId: String(m.clubId),
      status: m.status,
    };
    this.events.emit(ClubEvents.MembershipStatusChanged, event);
  }
}

const alreadyMember = () => new AppException('ALREADY_MEMBER', 'شما قبلاً در این کلوب ثبت‌نام کرده‌اید.', 409);

export const panelInProgress = () =>
  new AppException('PANEL_IN_PROGRESS', 'برای این ویدیو داوران تعیین شده‌اند؛ نتیجه با ارزیابی داوران ثبت می‌شود.', 409);

/** Admin view of the panel: names, each evaluation and the admin's approval of it. */
export function toJudgingDto(p: NonNullable<ClubMembershipDocument['judging']>) {
  return {
    assignedAt: p.assignedAt,
    assignedBy: String(p.assignedBy),
    outcome: p.outcome,
    decidedAt: p.decidedAt,
    judges: p.judges.map((j) => ({
      judgeId: String(j.judgeId),
      name: j.name,
      ...(j.evaluation
        ? { evaluation: { decision: j.evaluation.decision, scores: j.evaluation.scores, feedback: j.evaluation.feedback, at: j.evaluation.at, by: String(j.evaluation.by) } }
        : {}),
      ...(j.approval ? { approval: { status: j.approval.status, note: j.approval.note, at: j.approval.at, by: String(j.approval.by), fee: j.approval.fee, feeStatus: j.approval.feeStatus } } : {}),
    })),
  };
}
