import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type Model, type UpdateQuery, Types, isValidObjectId } from 'mongoose';
import type { ClubReviewInput, ClubStatus } from '@seko/shared';
import { ClubEvents, ClubMembership, ClubMembershipDocument, type ClubMembershipStatusChangedEvent } from './membership.schema.js';
import { ProClub, ProClubDocument } from './pro-club.schema.js';
import { CLUB_PAYMENT_GATEWAY, type ClubPaymentGateway } from './club-payment.gateway.js';
import { ReferenceService } from '../reference/reference.service.js';
import { FilesService } from '../files/files.service.js';
import { toFileDto } from '../files/file.schema.js';
import { UsersService } from '../users/users.service.js';
import type { UserDocument } from '../users/user.schema.js';
import { AppException } from '../common/errors.js';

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
    @Inject(CLUB_PAYMENT_GATEWAY) private readonly gateway: ClubPaymentGateway,
    private readonly ref: ReferenceService,
    private readonly files: FilesService,
    private readonly users: UsersService,
    private readonly events: EventEmitter2,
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
    const first = input.firstName ?? user.firstName;
    const last = input.lastName ?? user.lastName;
    const holderName = first && last ? `${first} ${last}` : existing?.holderName;
    if (!holderName) throw new AppException('NAME_REQUIRED', 'نام و نام خانوادگی برای درج در گواهی لازم است.', 400);
    const entry = { status: 'registered' as const, at: new Date() };

    if (existing) {
      // A rejected attempt is closed; joining again starts a fresh attempt (and a fresh payment).
      return this.transition(existing, ['rejected'], {
        $set: { status: 'registered', disciplineId: input.disciplineId, holderName, submissions: [] },
        $unset: { payment: 1, review: 1, reviewDueAt: 1 },
        $push: { history: entry },
      });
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
    const { trackId, payUrl } = await this.gateway.request({
      amount: club.fee,
      orderId: m.id,
      description: `حق عضویت ${club.title}`,
    });
    const updated = await this.transition(m, [m.status], {
      $set: { status: 'payment_pending', payment: { amount: club.fee, trackId, status: 'pending' } },
      $push: { history: { $each: this.entries(m.status, ['payment_pending'], now) } },
    });
    return { membership: updated, amount: club.fee, trackId, payUrl };
  }

  async verifyPayment(user: UserDocument, club: ProClubDocument, trackId: string) {
    const m = await this.requireMine(user, club);
    if (m.payment?.status === 'paid' && m.payment.trackId === trackId) return m;
    if (m.status !== 'payment_pending') throw invalidStatus();
    if (m.payment?.trackId !== trackId) throw new AppException('PAYMENT_MISMATCH', 'این پرداخت متعلق به عضویت شما نیست.', 400);
    const result = await this.gateway.verify(trackId);
    if (!result.paid || result.amount !== m.payment.amount) {
      throw new AppException('PAYMENT_FAILED', 'پرداخت ناموفق بود. دوباره تلاش کنید.', 402);
    }
    const now = new Date();
    return this.transition(m, ['payment_pending'], {
      $set: { status: 'video_pending', 'payment.status': 'paid', 'payment.refNumber': result.refNumber, 'payment.paidAt': now },
      $push: { history: { $each: [{ status: 'payment_completed', at: now }, { status: 'video_pending', at: now }] } },
    });
  }

  async submitVideo(user: UserDocument, club: ProClubDocument, fileId: string) {
    const m = await this.requireMine(user, club);
    if (m.status !== 'video_pending' && m.status !== 'correction_required') throw invalidStatus();
    const [file] = await this.files.findMany([fileId]);
    if (!file || file.kind !== 'video' || !file.ownerId.equals(user._id)) {
      throw new AppException('VIDEO_REQUIRED', 'ویدئوی بارگذاری‌شده معتبر نیست. دوباره بارگذاری کنید.', 400);
    }
    const now = new Date();
    return this.transition(m, [m.status], {
      $set: { status: 'under_review', reviewDueAt: new Date(now.getTime() + club.reviewDays * DAY) },
      $unset: { review: 1 },
      $push: { submissions: { fileId: file._id, submittedAt: now }, history: { status: 'under_review', at: now } },
    });
  }

  // ── admin ──────────────────────────────────────────────────────────────

  async list(q: { status?: ClubStatus; clubId?: string; page: number; limit: number }) {
    const filter: Record<string, unknown> = {};
    if (q.status) filter.status = q.status;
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
    return { ...this.dto(m, clubs.get(String(m.clubId))!), mobile: owner?.mobile, videoFile: video ? toFileDto(video) : undefined };
  }

  async review(id: string, admin: UserDocument, input: ClubReviewInput) {
    const m = await this.findById(id);
    if (m.status !== 'under_review') throw invalidStatus();
    const status: ClubStatus = input.decision === 'approve' ? 'approved' : input.decision === 'reject' ? 'rejected' : 'correction_required';
    const now = new Date();
    const updated = await this.transition(m, ['under_review'], {
      $set: { status, review: { decision: input.decision, scores: input.scores, feedback: input.feedback, by: admin._id, at: now } },
      $push: { history: { status, at: now, note: input.feedback } },
    });
    const clubs = await this.clubsById([m.clubId]);
    return this.dto(updated, clubs.get(String(m.clubId))!);
  }

  /** Atomically applies `update` iff the membership is still in one of `from`; otherwise 409. */
  async transition(m: ClubMembershipDocument, from: ClubStatus[], update: UpdateQuery<ClubMembership>) {
    const updated = await this.memberships
      .findOneAndUpdate({ _id: m._id, status: { $in: from } }, update, { returnDocument: 'after' })
      .exec();
    if (!updated) throw invalidStatus();
    if (updated.status !== m.status) this.emit(updated);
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
