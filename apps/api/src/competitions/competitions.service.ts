import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, type QueryFilter, Types, isValidObjectId } from 'mongoose';
import { CompetitionInput, CompetitionNotificationType, CompetitionStatus, CompetitionStatusLabels, PUBLIC_COMPETITION_STATUSES, normalizePersianText } from '@seko/shared';
import type { CompetitionCardDto, CompetitionDto, CompetitionListQuery, CompetitionPatch, NotificationType, RefereeDto } from '@seko/shared';
import { Competition, type CompetitionDocument } from './competition.schema.js';
import { CompetitionMatch } from './competition.schema.js';
import { type Actor, actorOf, competitionNotFound, escapeRegex, fullName, hasRole, invalidState, posterUrl, oneOf } from './competitions.helpers.js';
import { User } from '../users/user.schema.js';
import { SportClub } from '../sport-clubs/sport-club.schema.js';
import { FilesService } from '../files/files.service.js';
import { ReferenceService } from '../reference/reference.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AppException } from '../common/errors.js';
import type { UserDocument } from '../users/user.schema.js';
import { addDays, tehranInstant } from '../training/tehran.js';

/** Fields (and `rules` sub-keys) an organizer may still change while registration is open. */
const OPEN_EDITABLE = ['description', 'posterFileId', 'venue', 'address', 'capacity', 'rules'] as const;
const OPEN_EDITABLE_RULES = ['autoPublishResults', 'autoGenerateBrackets', 'tieBreakers'] as const;
const STRUCTURAL = ['title', 'sportId', 'provinceId', 'cityId', 'eventDate', 'eventEndDate', 'registrationDeadline', 'fee', 'genders', 'ageGroups', 'weightClasses'] as const;

export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };

@Injectable()
export class CompetitionsService {
  constructor(
    @InjectModel(Competition.name) readonly competitions: Model<Competition>,
    @InjectModel(CompetitionMatch.name) private readonly matches: Model<CompetitionMatch>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(SportClub.name) private readonly clubs: Model<SportClub>,
    private readonly files: FilesService,
    private readonly ref: ReferenceService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // ── dto ────────────────────────────────────────────────────────────────

  isRegistrationOpen(c: Pick<Competition, 'status' | 'registrationDeadline' | 'registeredCount' | 'capacity'>, now = new Date()) {
    return c.status === CompetitionStatus.RegistrationOpen && c.registrationDeadline > now && c.registeredCount < c.capacity;
  }

  toCard(c: CompetitionDocument, now = new Date()): CompetitionCardDto {
    return {
      id: c.id,
      title: c.title,
      sportId: c.sportId,
      provinceId: c.provinceId,
      cityId: c.cityId,
      venue: c.venue,
      eventDate: c.eventDate,
      eventEndDate: c.eventEndDate,
      registrationDeadline: c.registrationDeadline.toISOString(),
      capacity: c.capacity,
      registeredCount: c.registeredCount,
      fee: c.fee,
      status: c.status,
      registrationOpen: this.isRegistrationOpen(c, now),
      format: c.rules.format,
      weightModel: c.rules.weightModel,
      ...(c.posterFileId ? { posterUrl: posterUrl(c.posterFileId) } : {}),
    };
  }

  toDto(c: CompetitionDocument, opts: { owner?: boolean } = {}, now = new Date()): CompetitionDto {
    return {
      ...this.toCard(c, now),
      organizerName: c.organizerName,
      ...(c.clubName ? { clubName: c.clubName } : {}),
      description: c.description,
      ...(c.address ? { address: c.address } : {}),
      genders: [...c.genders],
      ageGroups: c.ageGroups,
      weightClasses: c.weightClasses,
      rules: c.rules,
      resultsPublished: c.resultsPublished,
      createdAt: c.createdAt.toISOString(),
      ...(c.publishedAt ? { publishedAt: c.publishedAt.toISOString() } : {}),
      ...(opts.owner
        ? {
            ownerId: String(c.ownerId),
            ...(c.rejectionReason ? { rejectionReason: c.rejectionReason } : {}),
            ...(c.posterFileId ? { posterFileId: c.posterFileId } : {}),
            refereeCount: c.referees.length,
          }
        : {}),
    };
  }

  // ── lookups ────────────────────────────────────────────────────────────

  async byId(id: string): Promise<CompetitionDocument> {
    const c = isValidObjectId(id) ? await this.competitions.findById(id).exec() : null;
    if (!c) throw competitionNotFound();
    return c;
  }

  /** The caller's own competition (any competition for the super admin); someone else's is a 404. */
  async owned(user: UserDocument, id: string): Promise<CompetitionDocument> {
    const c = await this.byId(id);
    const a = actorOf(user);
    if (!a.admin && !c.ownerId.equals(user._id)) throw competitionNotFound();
    return c;
  }

  async publicGet(id: string): Promise<CompetitionDto> {
    const c = await this.byId(id);
    if (!PUBLIC_COMPETITION_STATUSES.includes(c.status)) throw competitionNotFound();
    return this.toDto(c);
  }

  async publicList(q: CompetitionListQuery, now = new Date()): Promise<Page<CompetitionCardDto>> {
    const filter: QueryFilter<Competition> = { status: { $in: PUBLIC_COMPETITION_STATUSES } };
    if (q.status && PUBLIC_COMPETITION_STATUSES.includes(q.status)) filter.status = q.status;
    if (q.sportId) filter.sportId = q.sportId;
    if (q.cityId) filter.cityId = q.cityId;
    if (q.q) filter.searchTitle = { $regex: escapeRegex(normalizePersianText(q.q)) };
    if (q.open === 'true') {
      filter.status = CompetitionStatus.RegistrationOpen;
      filter.registrationDeadline = { $gt: now };
      filter.$expr = { $lt: ['$registeredCount', '$capacity'] };
    }
    return this.page(filter, { eventDate: 1 }, q, (c) => this.toCard(c, now));
  }

  async page<T>(filter: QueryFilter<Competition>, sort: Record<string, 1 | -1>, q: { page: number; pageSize: number }, map: (c: CompetitionDocument) => T): Promise<Page<T>> {
    const [rows, total] = await Promise.all([
      this.competitions.find(filter).sort({ ...sort, _id: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).exec(),
      this.competitions.countDocuments(filter),
    ]);
    return { items: rows.map(map), total, page: q.page, pageSize: q.pageSize };
  }

  // ── audit / notify ─────────────────────────────────────────────────────

  record(a: { id: Types.ObjectId | string; role: string }, action: string, id: string, changes?: Record<string, { before: unknown; after: unknown }>) {
    return this.audit.record({ actorId: String(a.id), actorRole: a.role, action, entity: 'competition', entityId: id, changes });
  }

  notify(userIds: (Types.ObjectId | string)[], kind: 'Status' | 'Registered' | 'Result', title: string, link: string, data?: Record<string, unknown>) {
    this.notifications.notifyQuietly(userIds, { type: CompetitionNotificationType[kind] as NotificationType, title, link, ...(data ? { data } : {}) });
  }

  // ── organizer ──────────────────────────────────────────────────────────

  private async validateRefs(owner: Types.ObjectId, p: { sportId?: string; provinceId?: string; cityId?: string; posterFileId?: string }) {
    if (p.sportId !== undefined && !this.ref.isValidDiscipline(p.sportId, owner)) throw new AppException('INVALID_DISCIPLINE', 'رشتهٔ ورزشی انتخاب‌شده معتبر نیست.', 400);
    if (p.provinceId && p.cityId && !this.ref.isValidCity(p.provinceId, p.cityId)) throw new AppException('INVALID_LOCATION', 'استان یا شهر انتخاب‌شده معتبر نیست.', 400);
    if (p.posterFileId) {
      await this.files.assertOwned([p.posterFileId], owner);
      const [f] = await this.files.findMany([p.posterFileId]);
      if (!f || f.kind !== 'photo') throw new AppException('FILE_NOT_OWNED', 'تصویر انتخاب‌شده معتبر نیست. دوباره بارگذاری کنید.', 400);
    }
  }

  private times(eventDate: string, eventEndDate: string) {
    return { startsAt: tehranInstant(eventDate, '00:00'), endsAt: tehranInstant(addDays(eventEndDate, 1), '00:00') };
  }

  async create(user: UserDocument, input: CompetitionInput): Promise<CompetitionDto> {
    if (!hasRole(user, 'club_manager', 'coach', 'super_admin')) throw new AppException('FORBIDDEN', 'فقط مدیر باشگاه یا مربی تأییدشده می‌تواند مسابقه ثبت کند.', 403);
    const a = actorOf(user);
    await this.validateRefs(user._id, input);
    const club = hasRole(user, 'club_manager') ? await this.clubs.findOne({ managerId: user._id }).select('name').lean<{ name: string }>().exec() : null;
    const eventEndDate = input.eventEndDate ?? input.eventDate;
    const doc = await this.competitions.create({
      ...input,
      eventEndDate,
      ...this.times(input.eventDate, eventEndDate),
      registrationDeadline: new Date(input.registrationDeadline),
      ownerId: user._id,
      organizerName: a.name,
      ...(club ? { clubName: club.name } : {}),
      status: CompetitionStatus.Draft,
      searchTitle: normalizePersianText(`${input.title} ${club?.name ?? a.name}`),
    });
    if (input.posterFileId) await this.files.publishPhotos([input.posterFileId]);
    await this.record(a, 'competition.create', doc.id);
    return this.toDto(doc, { owner: true });
  }

  async listMine(user: UserDocument, q: { status?: CompetitionStatus; page: number; pageSize: number }): Promise<Page<CompetitionDto>> {
    const filter: QueryFilter<Competition> = actorOf(user).admin ? {} : { ownerId: user._id };
    if (q.status) filter.status = q.status;
    return this.page(filter, { createdAt: -1 }, q, (c) => this.toDto(c, { owner: true }));
  }

  async getMine(user: UserDocument, id: string): Promise<CompetitionDto> {
    return this.toDto(await this.owned(user, id), { owner: true });
  }

  async update(user: UserDocument, id: string, patch: CompetitionPatch): Promise<CompetitionDto> {
    const c = await this.owned(user, id);
    const a = actorOf(user);
    const keys = Object.keys(patch);
    if (!keys.length) return this.toDto(c, { owner: true });
    let set: Record<string, unknown>;
    let filter: QueryFilter<Competition> = { _id: c._id, status: c.status };

    if (c.status === CompetitionStatus.Draft || c.status === CompetitionStatus.Rejected) {
      const base = c.toObject();
      const merged = { ...base, ...patch, rules: { ...base.rules, ...(patch.rules ?? {}) }, registrationDeadline: patch.registrationDeadline ?? base.registrationDeadline.toISOString() };
      const clean = {
        title: merged.title, sportId: merged.sportId, description: merged.description, posterFileId: merged.posterFileId, provinceId: merged.provinceId, cityId: merged.cityId,
        venue: merged.venue, address: merged.address, eventDate: merged.eventDate, eventEndDate: merged.eventEndDate, registrationDeadline: merged.registrationDeadline,
        capacity: merged.capacity, fee: merged.fee, genders: merged.genders, ageGroups: merged.ageGroups, weightClasses: merged.weightClasses, rules: merged.rules,
      };
      const r = CompetitionInput.safeParse(JSON.parse(JSON.stringify(clean)));
      if (!r.success) throw new AppException('VALIDATION_ERROR', r.error.issues[0].message, 400);
      await this.validateRefs(c.ownerId, patch);
      const eventEndDate = r.data.eventEndDate ?? r.data.eventDate;
      set = { ...r.data, eventEndDate, ...this.times(r.data.eventDate, eventEndDate), registrationDeadline: new Date(r.data.registrationDeadline), searchTitle: normalizePersianText(`${r.data.title} ${c.clubName ?? c.organizerName}`) };
    } else if (c.status === CompetitionStatus.RegistrationOpen) {
      if (keys.some((k) => !(OPEN_EDITABLE as readonly string[]).includes(k)) || keys.some((k) => (STRUCTURAL as readonly string[]).includes(k))) {
        throw invalidState('پس از انتشار فقط توضیحات، پوستر، سالن، نشانی، ظرفیت و تنظیمات انتشار نتایج و تساوی‌شکن قابل ویرایش است.', 'COMPETITION_LOCKED');
      }
      set = {};
      for (const k of keys.filter((x) => x !== 'rules' && x !== 'capacity')) set[k] = (patch as Record<string, unknown>)[k];
      if (patch.rules) {
        const bad = Object.keys(patch.rules).filter((k) => !(OPEN_EDITABLE_RULES as readonly string[]).includes(k));
        if (bad.length) throw invalidState('این تنظیمات پس از انتشار قابل تغییر نیست.', 'COMPETITION_LOCKED');
        set.rules = { ...c.rules, ...patch.rules };
      }
      if (patch.capacity !== undefined) {
        if (patch.capacity < c.registeredCount) throw new AppException('CAPACITY_BELOW_REGISTERED', 'ظرفیت نمی‌تواند کمتر از تعداد ثبت‌نام‌شده‌ها باشد.', 409);
        set.capacity = patch.capacity;
        filter = { ...filter, registeredCount: { $lte: patch.capacity } };
      }
      await this.validateRefs(c.ownerId, patch);
    } else {
      throw invalidState('این مسابقه در وضعیت فعلی قابل ویرایش نیست.', 'COMPETITION_LOCKED');
    }
    const updated = await this.competitions.findOneAndUpdate(filter, { $set: set }, { returnDocument: 'after' });
    if (!updated) throw invalidState('وضعیت مسابقه تغییر کرد. دوباره تلاش کنید.', 'COMPETITION_LOCKED');
    if (patch.posterFileId) await this.files.publishPhotos([patch.posterFileId]);
    const changes: Record<string, { before: unknown; after: unknown }> = {};
    for (const k of keys) changes[k] = { before: (c.toObject() as unknown as Record<string, unknown>)[k] ?? null, after: (patch as Record<string, unknown>)[k] };
    await this.record(a, 'competition.update', c.id, changes);
    return this.toDto(updated, { owner: true });
  }

  /** Conditional status change (one winner under concurrency). */
  private async move(filter: QueryFilter<Competition>, set: Record<string, unknown>): Promise<CompetitionDocument | null> {
    return this.competitions.findOneAndUpdate(filter, { $set: set }, { returnDocument: 'after' });
  }

  private wrongState(c: CompetitionDocument, what: string) {
    return invalidState(`برای ${what} وضعیت مسابقه باید مناسب باشد؛ وضعیت فعلی: ${CompetitionStatusLabels[c.status]}.`);
  }

  async submit(user: UserDocument, id: string): Promise<CompetitionDto> {
    const c = await this.owned(user, id);
    const moved = await this.move({ _id: c._id, status: { $in: [CompetitionStatus.Draft, CompetitionStatus.Rejected] } }, { status: CompetitionStatus.PendingApproval }).then(async (m) => {
      if (m) await this.competitions.updateOne({ _id: c._id }, { $unset: { rejectionReason: '' } });
      return m;
    });
    if (!moved) throw this.wrongState(c, 'ارسال برای تأیید');
    await this.record(actorOf(user), 'competition.submit', c.id, { status: { before: c.status, after: 'pending_approval' } });
    return this.toDto(moved, { owner: true });
  }

  async approve(id: string, admin: UserDocument, now = new Date()): Promise<CompetitionDto> {
    const c = await this.byId(id);
    if (c.status === CompetitionStatus.PendingApproval && c.registrationDeadline <= now) {
      throw invalidState('مهلت ثبت‌نام گذشته است؛ پیش از تأیید باید توسط برگزارکننده اصلاح شود.', 'DEADLINE_PASSED');
    }
    const moved = await this.move({ _id: c._id, status: CompetitionStatus.PendingApproval }, { status: CompetitionStatus.RegistrationOpen, publishedAt: now });
    if (!moved) throw this.wrongState(c, 'تأیید');
    await this.competitions.updateOne({ _id: c._id }, { $unset: { rejectionReason: '' } });
    await this.record(actorOf(admin), 'competition.approve', c.id, { status: { before: 'pending_approval', after: 'registration_open' } });
    this.notify([c.ownerId], 'Status', `مسابقه «${c.title}» تأیید و منتشر شد.`, '/club/competitions', { competitionId: c.id });
    return this.toDto(moved, { owner: true });
  }

  async reject(id: string, reason: string, admin: UserDocument): Promise<CompetitionDto> {
    const c = await this.byId(id);
    const moved = await this.move({ _id: c._id, status: CompetitionStatus.PendingApproval }, { status: CompetitionStatus.Rejected, rejectionReason: reason });
    if (!moved) throw this.wrongState(c, 'رد');
    await this.record(actorOf(admin), 'competition.reject', c.id, { status: { before: 'pending_approval', after: 'rejected' }, rejectionReason: { before: null, after: reason } });
    this.notify([c.ownerId], 'Status', `مسابقه «${c.title}» رد شد. دلیل: ${reason}`, '/club/competitions', { competitionId: c.id });
    return this.toDto(moved, { owner: true });
  }

  async adminList(q: { status?: CompetitionStatus; q?: string; page: number; pageSize: number }): Promise<Page<CompetitionDto>> {
    const filter: QueryFilter<Competition> = {};
    if (q.status) filter.status = q.status;
    if (q.q) filter.searchTitle = { $regex: escapeRegex(normalizePersianText(q.q)) };
    return this.page(filter, { createdAt: -1 }, q, (c) => this.toDto(c, { owner: true }));
  }

  async adminGet(id: string): Promise<CompetitionDto> {
    return this.toDto(await this.byId(id), { owner: true });
  }

  async closeRegistration(user: UserDocument, id: string): Promise<CompetitionDto> {
    const c = await this.owned(user, id);
    const moved = await this.move({ _id: c._id, status: CompetitionStatus.RegistrationOpen }, { status: CompetitionStatus.RegistrationClosed });
    if (!moved) throw this.wrongState(c, 'بستن ثبت‌نام');
    await this.record(actorOf(user), 'competition.close_registration', c.id, { status: { before: c.status, after: 'registration_closed' } });
    return this.toDto(moved, { owner: true });
  }

  /** Job: open competitions past their deadline become `registration_closed`. */
  async closeDue(now: Date): Promise<CompetitionDocument[]> {
    const due = await this.competitions.find({ status: CompetitionStatus.RegistrationOpen, registrationDeadline: { $lte: now } }).limit(200).exec();
    const closed: CompetitionDocument[] = [];
    for (const c of due) {
      const m = await this.move({ _id: c._id, status: CompetitionStatus.RegistrationOpen }, { status: CompetitionStatus.RegistrationClosed });
      if (m) {
        closed.push(m);
        await this.record({ id: '', role: 'system' }, 'competition.close_registration', c.id, { status: { before: 'registration_open', after: 'registration_closed' } });
      }
    }
    return closed;
  }

  async start(user: UserDocument, id: string, now = new Date()): Promise<CompetitionDto> {
    const c = await this.owned(user, id);
    const moved = await this.move({ _id: c._id, status: CompetitionStatus.BracketsGenerated }, { status: CompetitionStatus.InProgress, startedAt: now });
    if (!moved) throw this.wrongState(c, 'شروع مسابقه (پس از تولید جدول‌ها)');
    await this.record(actorOf(user), 'competition.start', c.id, { status: { before: c.status, after: 'in_progress' } });
    return this.toDto(moved, { owner: true });
  }

  async finish(user: UserDocument, id: string, now = new Date()): Promise<CompetitionDto> {
    const c = await this.owned(user, id);
    if (c.status !== CompetitionStatus.InProgress) throw this.wrongState(c, 'پایان مسابقه');
    const open = await this.matches.countDocuments({ competitionId: c._id, status: { $nin: ['confirmed', 'bye'] } });
    if (open) throw invalidState(`${open} مسابقه هنوز نتیجهٔ رسمی ندارد.`, 'MATCHES_PENDING');
    const moved = await this.markFinished(c._id, now);
    if (!moved) throw this.wrongState(c, 'پایان مسابقه');
    await this.record(actorOf(user), 'competition.finish', c.id, { status: { before: 'in_progress', after: 'finished' } });
    return this.toDto(moved, { owner: true });
  }

  /** in_progress -> finished (once); also publishes the results when configured. */
  async markFinished(id: Types.ObjectId, now: Date): Promise<CompetitionDocument | null> {
    const c = await this.competitions.findById(id).lean();
    if (!c) return null;
    return this.move({ _id: id, status: CompetitionStatus.InProgress }, { status: CompetitionStatus.Finished, finishedAt: now, ...(c.rules.autoPublishResults ? { resultsPublished: true } : {}) });
  }

  async publishResults(user: UserDocument, id: string): Promise<CompetitionDto> {
    const c = await this.owned(user, id);
    if (!oneOf(c.status, CompetitionStatus.InProgress, CompetitionStatus.Finished)) throw this.wrongState(c, 'انتشار نتایج');
    const moved = await this.move({ _id: c._id }, { resultsPublished: true });
    await this.record(actorOf(user), 'competition.publish_results', c.id);
    return this.toDto(moved!, { owner: true });
  }

  // ── referees ───────────────────────────────────────────────────────────

  private refereeDto = (r: { userId: Types.ObjectId; name: string; mobile: string }): RefereeDto => ({ userId: String(r.userId), name: r.name, mobile: r.mobile });

  async referees(user: UserDocument, id: string): Promise<RefereeDto[]> {
    return (await this.owned(user, id)).referees.map(this.refereeDto);
  }

  async addReferee(user: UserDocument, id: string, mobile: string): Promise<RefereeDto[]> {
    const c = await this.owned(user, id);
    if (oneOf(c.status, CompetitionStatus.Finished, CompetitionStatus.Cancelled)) throw this.wrongState(c, 'افزودن داور');
    const ref = await this.users.findOne({ mobile }).select({ firstName: 1, lastName: 1, mobile: 1, suspended: 1 }).lean();
    if (!ref || ref.suspended) throw new AppException('USER_NOT_FOUND', 'کاربری با این شماره پیدا نشد. داور باید در سِکو حساب داشته باشد.', 404);
    const moved = await this.competitions.findOneAndUpdate(
      { _id: c._id, 'referees.userId': { $ne: ref._id } },
      { $push: { referees: { userId: ref._id, name: fullName(ref), mobile: ref.mobile } } },
      { returnDocument: 'after' },
    );
    const fresh = moved ?? (await this.byId(id));
    if (moved) {
      await this.record(actorOf(user), 'competition.referee_add', c.id, { referee: { before: null, after: String(ref._id) } });
      this.notify([ref._id], 'Status', `شما به‌عنوان داور مسابقه «${c.title}» انتخاب شدید.`, '/competitions/refereeing', { competitionId: c.id });
    }
    return fresh.referees.map(this.refereeDto);
  }

  async removeReferee(user: UserDocument, id: string, userId: string): Promise<RefereeDto[]> {
    const c = await this.owned(user, id);
    if (!isValidObjectId(userId)) return c.referees.map(this.refereeDto);
    const moved = await this.competitions.findOneAndUpdate({ _id: c._id, 'referees.userId': new Types.ObjectId(userId) }, { $pull: { referees: { userId: new Types.ObjectId(userId) } } }, { returnDocument: 'after' });
    if (moved) {
      await this.record(actorOf(user), 'competition.referee_remove', c.id, { referee: { before: userId, after: null } });
      // Unassign from matches that have no official result yet.
      await this.matches.updateMany({ competitionId: c._id, refereeId: new Types.ObjectId(userId), status: { $nin: ['confirmed', 'bye'] } }, { $unset: { refereeId: '' } });
    }
    return (moved ?? c).referees.map(this.refereeDto);
  }

  async auditTrail(user: UserDocument, id: string) {
    const c = await this.owned(user, id);
    const rows = await this.audit.list({ entity: 'competition', limit: 200 });
    return rows.filter((r) => r.entityId === c.id).slice(0, 100).map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  }

  assertActor(a: Actor, c: CompetitionDocument) {
    if (!a.admin && !c.ownerId.equals(a.id)) throw competitionNotFound();
  }
}
