import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { normalizePersianText, type OrgCoachRow, type OrgProfileDto, type SportClubProfileInput } from '@seko/shared';
import { SportClub, SportClubDocument } from './sport-club.schema.js';
import { Application } from '../registrations/application.schema.js';
import { User, UserDocument } from '../users/user.schema.js';
import { ReferenceService } from '../reference/reference.service.js';
import { AppException } from '../common/errors.js';
import { DomainEvents, type CoachInvitedEvent } from '../notifications/domain-events.js';
import { CoachLink } from '../training/training.schemas.js';

const profileNotFound = () => new AppException('CLUB_PROFILE_NOT_FOUND', 'هنوز مشخصات باشگاه ثبت نشده است.', 404);
const clubNotFound = () => new AppException('CLUB_NOT_FOUND', 'باشگاه یافت نشد.', 404);
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface StudentRow {
  id: string;
  name: string;
  coachId: string;
  coachName: string;
  since?: Date;
}

@Injectable()
export class SportClubsService {
  constructor(
    @InjectModel(SportClub.name) private readonly clubs: Model<SportClub>,
    @InjectModel(Application.name) private readonly applications: Model<Application>,
    @InjectModel(CoachLink.name) private readonly coachLinks: Model<CoachLink>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly ref: ReferenceService,
    private readonly events: EventEmitter2,
  ) {}

  // ── club manager ───────────────────────────────────────────────────────

  async myClub(manager: UserDocument): Promise<SportClubDocument> {
    const club = await this.clubs.findOne({ managerId: manager._id }).exec();
    if (!club) throw profileNotFound();
    return club;
  }

  async upsertProfile(manager: UserDocument, input: SportClubProfileInput) {
    if (!this.ref.isValidCity(input.provinceId, input.cityId)) {
      throw new AppException('INVALID_LOCATION', 'استان یا شهر انتخاب‌شده معتبر نیست.', 400);
    }
    if (!input.disciplines.every((d) => this.ref.isValidDiscipline(d))) {
      throw new AppException('INVALID_DISCIPLINE', 'رشتهٔ ورزشی انتخاب‌شده معتبر نیست.', 400);
    }
    const disciplines = [...new Set(input.disciplines)];
    const club = await this.clubs
      .findOneAndUpdate(
        { managerId: manager._id },
        { $set: { ...input, disciplines, searchName: normalizePersianText(input.name) }, $setOnInsert: { managerId: manager._id } },
        { upsert: true, returnDocument: 'after' },
      )
      .exec();
    return this.profileDto(club!);
  }

  async profile(manager: UserDocument) {
    return this.profileDto(await this.myClub(manager));
  }

  async coaches(manager: UserDocument) {
    return this.coachRows(await this.myClub(manager));
  }

  /** Invites a coach by code. The coach must accept before the club sees their students (consent step). */
  async addCoach(manager: UserDocument, coachCode: string) {
    const club = await this.myClub(manager);
    const coach = await this.users
      .findOne({ roles: { $elemMatch: { role: 'coach', status: 'approved', coachCode } } })
      .exec();
    if (!coach) throw new AppException('COACH_NOT_FOUND', 'مربی تأییدشده‌ای با این کد یافت نشد.', 404);
    const res = await this.clubs.updateOne(
      { _id: club._id, coachIds: { $ne: coach._id }, pendingCoachIds: { $ne: coach._id } },
      { $push: { pendingCoachIds: coach._id } },
    );
    if (!res.matchedCount) throw new AppException('COACH_ALREADY_IN_CLUB', 'این مربی قبلاً به باشگاه اضافه شده است.', 409);
    const invited: CoachInvitedEvent = { clubId: club.id as string, clubName: club.name, coachId: coach.id as string };
    this.events.emit(DomainEvents.CoachInvited, invited);
    const [row] = await this.coachRows({ coachIds: [], pendingCoachIds: [coach._id] });
    return row;
  }

  async removeCoach(manager: UserDocument, coachId: string) {
    const club = await this.myClub(manager);
    const id = isValidObjectId(coachId) ? new Types.ObjectId(coachId) : null;
    const res = id
      ? await this.clubs.updateOne(
          { _id: club._id, $or: [{ coachIds: id }, { pendingCoachIds: id }] },
          { $pull: { coachIds: id, pendingCoachIds: id } },
        )
      : { matchedCount: 0 };
    if (!res.matchedCount) throw new AppException('COACH_NOT_IN_CLUB', 'این مربی در باشگاه شما نیست.', 404);
  }

  // ── coach: club invitations ────────────────────────────────────────────

  async invitesFor(coach: UserDocument) {
    const clubs = await this.clubs.find({ pendingCoachIds: coach._id }).sort({ createdAt: -1 }).exec();
    return clubs.map((c) => this.inviteDto(c));
  }

  async answerInvite(coach: UserDocument, clubId: string, accept: boolean) {
    const id = isValidObjectId(clubId) ? new Types.ObjectId(clubId) : null;
    const update = accept
      ? { $pull: { pendingCoachIds: coach._id }, $addToSet: { coachIds: coach._id } }
      : { $pull: { pendingCoachIds: coach._id } };
    const club = id
      ? await this.clubs.findOneAndUpdate({ _id: id, pendingCoachIds: coach._id }, update, { returnDocument: 'after' }).exec()
      : null;
    if (!club) throw new AppException('CLUB_INVITE_NOT_FOUND', 'دعوتی از این باشگاه برای شما یافت نشد.', 404);
    return this.inviteDto(club);
  }

  private inviteDto(c: SportClubDocument) {
    return {
      clubId: c.id as string,
      name: c.name,
      provinceName: this.ref.provinceName(c.provinceId),
      cityName: this.ref.cityName(c.cityId),
      disciplines: this.disciplines(c.disciplines),
    };
  }

  async students(manager: UserDocument, q: { coachId?: string; q?: string }) {
    const club = await this.myClub(manager);
    let rows = await this.studentRows(club.coachIds);
    if (q.coachId) rows = rows.filter((r) => r.coachId === q.coachId);
    if (q.q?.trim()) {
      const needle = normalizePersianText(q.q);
      rows = rows.filter((r) => normalizePersianText(r.name).includes(needle));
    }
    return rows;
  }

  // ── legal entity ───────────────────────────────────────────────────────

  async orgSummary(user: UserDocument) {
    const org = await this.orgOf(user);
    const clubs = await this.clubs.find({ provinceId: org.provinceId }).exec();
    const coachIds = uniqueIds(clubs.flatMap((c) => c.coachIds));
    const students = await this.studentRows(coachIds);
    return {
      organizationName: org.organizationName,
      provinceId: org.provinceId,
      provinceName: this.ref.provinceName(org.provinceId) ?? org.provinceId,
      clubCount: clubs.length,
      coachCount: coachIds.length,
      studentCount: new Set(students.map((s) => s.id)).size,
    };
  }

  /** The clubs of the organization's province. */
  async orgClubDocs(user: UserDocument): Promise<SportClubDocument[]> {
    const org = await this.orgOf(user);
    return this.clubs.find({ provinceId: org.provinceId }).sort({ searchName: 1 }).exec();
  }

  async orgProfile(user: UserDocument): Promise<OrgProfileDto> {
    const org = await this.orgOf(user);
    return {
      organizationName: org.organizationName,
      position: org.position,
      representative: fullName(user),
      provinceName: this.ref.provinceName(org.provinceId) ?? '',
      cityName: this.ref.cityName(org.cityId) ?? '',
      ...(org.approvedAt ? { approvedAt: org.approvedAt.toISOString() } : {}),
    };
  }

  /** Every coach of the province's clubs, once, with the clubs they work at (no user ids). */
  async orgCoaches(user: UserDocument): Promise<OrgCoachRow[]> {
    const clubs = await this.orgClubDocs(user);
    const rows = await this.coachRows({ coachIds: uniqueIds(clubs.flatMap((c) => c.coachIds)) });
    return rows.map((r) => ({
      name: r.name,
      coachCode: r.coachCode,
      disciplines: r.disciplines.map((d) => d.name),
      clubs: clubs.filter((c) => c.coachIds.some((id) => String(id) === r.id)).map((c) => c.name),
      students: r.studentCount,
    }));
  }

  async orgClubs(user: UserDocument, q: { cityId?: string; q?: string }) {
    const org = await this.orgOf(user);
    const filter: Record<string, unknown> = { provinceId: org.provinceId };
    if (q.cityId) filter.cityId = q.cityId;
    if (q.q?.trim()) filter.searchName = { $regex: escapeRegex(normalizePersianText(q.q)) };
    const clubs = await this.clubs.find(filter).sort({ searchName: 1 }).exec();
    const managers = await this.users.find({ _id: { $in: clubs.map((c) => c.managerId) } }).exec();
    const managerName = new Map(managers.map((m) => [m.id as string, fullName(m)]));
    return Promise.all(
      clubs.map(async (c) => ({ ...(await this.profileDto(c)), managerName: managerName.get(String(c.managerId)) })),
    );
  }

  async orgClub(user: UserDocument, id: string) {
    const org = await this.orgOf(user);
    const club = isValidObjectId(id) ? await this.clubs.findOne({ _id: id, provinceId: org.provinceId }).exec() : null;
    if (!club) throw clubNotFound();
    const coaches = await this.coachRows({ coachIds: club.coachIds });
    // Oversight view: coach names, codes and counts only — no user ids, no student personal data.
    const coachView = coaches.map((c) => ({ name: c.name, coachCode: c.coachCode, disciplines: c.disciplines, studentCount: c.studentCount }));
    return { ...(await this.profileDto(club)), coaches: coachView };
  }

  /** Organization and province from the user's approved legal-entity application. */
  private async orgOf(user: UserDocument) {
    const entry = user.roles.find((r) => r.role === 'legal_entity' && r.status === 'approved');
    const app = entry?.applicationId ? await this.applications.findById(entry.applicationId).exec() : null;
    const data = app?.data as { provinceId?: string; cityId?: string; organizationName?: string; position?: string } | undefined;
    if (!data?.provinceId) throw new AppException('FORBIDDEN', 'به این بخش دسترسی ندارید.', 403);
    return { provinceId: data.provinceId, organizationName: data.organizationName ?? '', cityId: data.cityId ?? '', position: data.position ?? '', approvedAt: app?.decidedAt };
  }

  // ── shared projections ─────────────────────────────────────────────────

  private async profileDto(c: SportClubDocument) {
    const students = await this.studentRows(c.coachIds);
    return {
      id: c.id as string,
      name: c.name,
      provinceId: c.provinceId,
      provinceName: this.ref.provinceName(c.provinceId),
      cityId: c.cityId,
      cityName: this.ref.cityName(c.cityId),
      address: c.address,
      phone: c.phone,
      disciplines: this.disciplines(c.disciplines),
      description: c.description,
      coachCount: c.coachIds.length,
      studentCount: new Set(students.map((s) => s.id)).size,
    };
  }

  private disciplines(ids: string[]) {
    return ids.map((id) => ({ id, name: this.ref.disciplineName(id) ?? id }));
  }

  /** Active coaches (with student counts) followed by invited coaches who have not accepted (no student data). */
  private async coachRows(club: Pick<SportClub, 'coachIds'> & { pendingCoachIds?: Types.ObjectId[] }) {
    const pending = club.pendingCoachIds ?? [];
    const coaches = await this.users
      .find({ _id: { $in: [...club.coachIds, ...pending] }, roles: { $elemMatch: { role: 'coach', status: 'approved' } } })
      .exec();
    const appIds = coaches.map((c) => c.roles.find((r) => r.role === 'coach')?.applicationId).filter(Boolean);
    const apps = await this.applications.find({ _id: { $in: appIds } }).exec();
    const appById = new Map(apps.map((a) => [a.id as string, a]));
    const students = await this.studentRows(club.coachIds);
    const isPending = new Set(pending.map(String));
    const rows = coaches.map((c) => {
      const role = c.roles.find((r) => r.role === 'coach')!;
      const data = appById.get(String(role.applicationId))?.data as { firstName?: string; lastName?: string; disciplines?: string[] } | undefined;
      const status = isPending.has(c.id as string) ? ('pending' as const) : ('active' as const);
      return {
        id: c.id as string,
        name: data?.firstName ? `${data.firstName} ${data.lastName}` : fullName(c),
        coachCode: role.coachCode,
        disciplines: this.disciplines(data?.disciplines ?? []),
        status,
        studentCount: status === 'active' ? students.filter((s) => s.coachId === c.id).length : 0,
      };
    });
    return rows.sort((a, b) => (a.status === b.status ? 0 : a.status === 'active' ? -1 : 1));
  }

  /**
   * One row per (student, coach) active link among `coachIds`: a student training with two of the club's coaches
   * appears under each (counts of distinct students use a Set of ids).
   */
  private async studentRows(coachIds: Types.ObjectId[]): Promise<StudentRow[]> {
    if (!coachIds.length) return [];
    const links = await this.coachLinks.find({ coachId: { $in: coachIds }, status: 'active' }).lean();
    const studentIds = uniqueIds(links.map((l) => l.studentId));
    const [apps, coachNames] = await Promise.all([
      this.applications.find({ role: 'student', status: 'approved', userId: { $in: studentIds } }).sort({ decidedAt: -1 }).exec(),
      this.coachNamesFromApplications(coachIds),
    ]);
    const names = new Map<string, string>();
    for (const a of apps) {
      const d = a.data as unknown as { firstName: string; lastName: string };
      if (!names.has(String(a.userId))) names.set(String(a.userId), `${d.firstName} ${d.lastName}`);
    }
    const rows: StudentRow[] = links
      .filter((l) => names.has(String(l.studentId)))
      .map((l) => ({
        id: String(l.studentId),
        name: names.get(String(l.studentId))!,
        coachId: String(l.coachId),
        coachName: coachNames.get(String(l.coachId)) ?? '',
        since: l.createdAt,
      }));
    return rows.sort((x, y) => x.name.localeCompare(y.name, 'fa') || x.coachName.localeCompare(y.coachName, 'fa'));
  }

  private async coachNamesFromApplications(coachIds: Types.ObjectId[]) {
    const apps = await this.applications.find({ userId: { $in: coachIds }, role: 'coach', status: 'approved' }).exec();
    return new Map(apps.map((a) => [String(a.userId), `${(a.data as { firstName: string }).firstName} ${(a.data as { lastName: string }).lastName}`]));
  }
}

const fullName = (u: UserDocument) => [u.firstName, u.lastName].filter(Boolean).join(' ');
const uniqueIds = (ids: Types.ObjectId[]) => [...new Map(ids.map((i) => [String(i), i])).values()];
