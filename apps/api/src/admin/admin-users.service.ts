import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, type Model } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { SessionStore } from '../auth/session.store';
import { guardedRead } from '../common/db-guard';
import { AppError } from '../common/errors';
import { maskNationalId, normalizeDigits } from '../common/input-rules';
import { City } from '../geo/city.schema';
import { OBJECT_ID_RE, searchKey } from '../geo/geo-normalize';
import { Province } from '../geo/province.schema';
import { Sport } from '../geo/sport.schema';
import { RateLimiter } from '../redis/rate-limiter';
import { FULL_PII_ROLES } from '../rbac/permissions';
import { AccountStatusHistory } from '../users/account-status-history.schema';
import type { AccountStatus, Role } from '../users/account-status';
import { ClubManagerProfile } from '../users/profiles/club-manager-profile.schema';
import { OrganizationProfile } from '../users/profiles/organization-profile.schema';
import { RefereeProfile } from '../users/profiles/referee-profile.schema';
import { StudentProfile } from '../users/profiles/student-profile.schema';
import { TrainerProfile } from '../users/profiles/trainer-profile.schema';
import { User } from '../users/user.schema';
import { nameSearchKeys, UsersService } from '../users/users.service';
import {
  USER_DOCUMENTS, USER_NOTIFIER, type UserDocumentsLister, type UserNotifier,
} from './admin-ports';
import type { ChangeStatusDto, PatchUserDto, SearchUsersDto, UserDetailDto, UserListItemDto, UserSearchResultDto } from './admin-users.dto';
import { maskMobile } from './pii';

export const END_USER_ROLES: readonly Role[] = ['student', 'trainer', 'club_manager', 'organization', 'referee'];
export const isStaffRole = (r: string): boolean => !END_USER_ROLES.includes(r as Role);

export interface AdminActor {
  id: string;
  role: Role;
}

/** Per-actor budgets (fixed 60 s window) so a stolen admin session cannot bulk-harvest PII unnoticed. */
export const ADMIN_USER_LIMITS = { search: 60, detail: 120, mutate: 30, windowSeconds: 60 } as const;

const LIST_FIELDS = 'nationalId mobile firstName lastName role status provinceId cityId sportId createdAt';
const DETAIL_FIELDS = `${LIST_FIELDS} birthDate gender statusReason lastLoginAt`;
const REASON_REQUIRED_TO: readonly AccountStatus[] = ['rejected', 'suspended', 'blocked'];
const PATCH_ORDER = ['firstName', 'lastName', 'birthDate', 'gender', 'provinceId', 'cityId', 'sportId'] as const;
const NAME_RE = /^[\p{L}\p{M}‌ ]+$/u;

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const prefix = (s: string): { $regex: string } => ({ $regex: `^${escapeRe(s)}` });
const validation = (fields: string[]): AppError => new AppError('VALIDATION_FAILED', 400, { fields });

type Raw = Partial<User> & { _id: { toString(): string } };
type Named = { _id: { toString(): string }; name: string };

function isoDate(d: Date | undefined): string {
  return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : '';
}

/** Parses a strict YYYY-MM-DD calendar date (1900..today); null when invalid. */
function parseBirthDate(s: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null;
  return d.getUTCFullYear() >= 1900 && d.getTime() <= Date.now() ? d : null;
}

@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(AccountStatusHistory.name) private readonly history: Model<AccountStatusHistory>,
    @InjectModel(Province.name) private readonly provinces: Model<Province>,
    @InjectModel(City.name) private readonly cities: Model<City>,
    @InjectModel(Sport.name) private readonly sports: Model<Sport>,
    @InjectModel(StudentProfile.name) private readonly studentProfiles: Model<StudentProfile>,
    @InjectModel(TrainerProfile.name) private readonly trainerProfiles: Model<TrainerProfile>,
    @InjectModel(ClubManagerProfile.name) private readonly clubProfiles: Model<ClubManagerProfile>,
    @InjectModel(OrganizationProfile.name) private readonly orgProfiles: Model<OrganizationProfile>,
    @InjectModel(RefereeProfile.name) private readonly refereeProfiles: Model<RefereeProfile>,
    private readonly usersService: UsersService,
    private readonly sessions: SessionStore,
    private readonly audit: AuditService,
    private readonly limiter: RateLimiter,
    @Inject(USER_NOTIFIER) private readonly notifier: UserNotifier,
    @Inject(USER_DOCUMENTS) private readonly documents: UserDocumentsLister,
  ) {}

  // ---------------------------------------------------------------- search

  async search(actor: AdminActor, dto: SearchUsersDto): Promise<UserSearchResultDto> {
    await this.limit(actor, 'search');
    const page = dto.page ?? 1;
    const pageSize = dto.pageSize ?? 20;

    // Staff accounts are listed only when asked for by `role` AND the actor is a super_admin.
    let roles: readonly string[];
    if (dto.role) roles = isStaffRole(dto.role) && actor.role !== 'super_admin' ? [] : [dto.role];
    else roles = END_USER_ROLES;
    const filter: Record<string, unknown> = { role: { $in: roles } };
    if (dto.status) filter.status = dto.status;
    if (dto.provinceIds?.length) filter.provinceId = { $in: dto.provinceIds };
    if (dto.cityIds?.length) filter.cityId = { $in: dto.cityIds };
    if (dto.sportIds?.length) filter.sportId = { $in: dto.sportIds };
    const or = this.textFilter(dto.q);
    if (or) filter.$or = or;

    if (roles.length === 0) return { items: [], total: 0, page, pageSize };

    const [rows, total] = await Promise.all([
      guardedRead(
        this.users
          .find(filter)
          .select(LIST_FIELDS)
          .sort({ createdAt: -1, _id: 1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .lean<Raw[]>()
          .exec(),
      ),
      guardedRead(this.users.countDocuments(filter).exec()),
    ]);
    const [prov, city, sport] = await Promise.all([
      this.names(this.provinces, rows.map((r) => r.provinceId)),
      this.names(this.cities, rows.map((r) => r.cityId)),
      this.names(this.sports, rows.map((r) => r.sportId)),
    ]);
    const items: UserListItemDto[] = rows.map((r) => ({
      id: r._id.toString(),
      fullName: `${r.firstName ?? ''} ${r.lastName ?? ''}`.trim(),
      role: r.role!,
      status: r.status!,
      maskedNationalId: maskNationalId(r.nationalId!),
      mobile: maskMobile(r.mobile!),
      province: prov.get(r.provinceId ?? '') ?? '',
      city: city.get(r.cityId ?? '') ?? '',
      sport: sport.get(r.sportId ?? '') ?? '',
      createdAt: r.createdAt!.toISOString(),
    }));
    return { items, total, page, pageSize };
  }

  /**
   * Index-friendly text filter. Digits only -> anchored prefix on mobile / nationalId (their unique indexes);
   * anything else -> anchored prefix on the normalised name keys (first+last, last+first). Never an unanchored regex.
   */
  private textFilter(raw: string | undefined): Record<string, unknown>[] | null {
    if (raw === undefined || raw.trim() === '') return null;
    const digits = normalizeDigits(raw).replace(/[\s\-‌]/g, '');
    if (/^[0-9]+$/.test(digits)) {
      if (digits.length < 2) throw validation(['q']);
      const or: Record<string, unknown>[] = [{ mobile: prefix(digits) }, { nationalId: prefix(digits) }];
      if (digits.startsWith('9')) or.push({ mobile: prefix(`0${digits}`) });
      return or;
    }
    const key = searchKey(raw);
    if (key.length < 2) throw validation(['q']);
    return [{ searchName: prefix(key) }, { searchNameRev: prefix(key) }];
  }

  private async names(model: Model<Province> | Model<City> | Model<Sport>, ids: (string | undefined)[]): Promise<Map<string, string>> {
    const valid = [...new Set(ids.filter((i): i is string => typeof i === 'string' && OBJECT_ID_RE.test(i)))];
    if (!valid.length) return new Map();
    const rows = await guardedRead(
      (model as unknown as Model<{ name: string }>).find({ _id: { $in: valid } }).select('name').lean<Named[]>().exec(),
    );
    return new Map(rows.map((r) => [r._id.toString(), r.name]));
  }

  // ---------------------------------------------------------------- detail

  async detail(actor: AdminActor, id: string, ip?: string): Promise<UserDetailDto> {
    await this.limit(actor, 'detail');
    const user = await this.loadTarget(id);
    if (isStaffRole(user.role!) && actor.role !== 'super_admin') throw new AppError('USER_NOT_FOUND', 404);
    const out = await this.buildDetail(actor, id, user);
    await this.audit.record({
      actorId: actor.id, actorRole: actor.role, action: 'user.view_full', targetType: 'user', targetId: id, meta: { userId: id }, ...(ip ? { ip } : {}),
    });
    return out;
  }

  private async loadTarget(id: string): Promise<Raw> {
    if (!isValidObjectId(id) || !OBJECT_ID_RE.test(id)) throw new AppError('USER_NOT_FOUND', 404);
    const u = await guardedRead(this.users.findById(id).select(DETAIL_FIELDS).lean<Raw>().exec());
    if (!u) throw new AppError('USER_NOT_FOUND', 404);
    return u;
  }

  private async buildDetail(actor: AdminActor, id: string, u: Raw): Promise<UserDetailDto> {
    const full = FULL_PII_ROLES.includes(actor.role);
    const [prov, city, sport, profile, documents, hist] = await Promise.all([
      this.names(this.provinces, [u.provinceId]),
      this.names(this.cities, [u.cityId]),
      this.names(this.sports, [u.sportId]),
      this.profileOf(id, u.role!),
      this.documents.listForUser(id),
      guardedRead(this.history.find({ userId: id }).sort({ createdAt: -1, _id: -1 }).lean().exec()),
    ]);
    const actorIds = [...new Set(hist.map((h) => h.actorId).filter((a): a is string => !!a && OBJECT_ID_RE.test(a)))];
    const actors = actorIds.length
      ? await guardedRead(this.users.find({ _id: { $in: actorIds } }).select('firstName lastName').lean<Raw[]>().exec())
      : [];
    const actorName = new Map(actors.map((a) => [a._id.toString(), `${a.firstName ?? ''} ${a.lastName ?? ''}`.trim()]));
    const ref = (map: Map<string, string>, rid: string | undefined) => (rid && map.has(rid) ? { id: rid, name: map.get(rid)! } : null);

    return {
      id,
      role: u.role!,
      status: u.status!,
      ...(u.statusReason ? { statusReason: u.statusReason } : {}),
      firstName: u.firstName ?? '',
      lastName: u.lastName ?? '',
      nationalId: full ? u.nationalId! : maskNationalId(u.nationalId!),
      mobile: full ? u.mobile! : maskMobile(u.mobile!),
      birthDate: isoDate(u.birthDate),
      gender: u.gender ?? '',
      province: ref(prov, u.provinceId),
      city: ref(city, u.cityId),
      sport: ref(sport, u.sportId),
      profile,
      documents,
      statusHistory: hist.map((h) => ({
        from: h.from,
        to: h.to,
        ...(h.reason ? { reason: h.reason } : {}),
        ...(h.actorId && actorName.get(h.actorId) ? { actorName: actorName.get(h.actorId)! } : {}),
        createdAt: h.createdAt.toISOString(),
      })),
      createdAt: u.createdAt!.toISOString(),
      ...(u.lastLoginAt ? { lastLoginAt: u.lastLoginAt.toISOString() } : {}),
    };
  }

  private async profileOf(userId: string, role: string): Promise<Record<string, unknown>> {
    const model: Model<{ userId: string }> | undefined = (
      {
        student: this.studentProfiles,
        trainer: this.trainerProfiles,
        club_manager: this.clubProfiles,
        organization: this.orgProfiles,
        referee: this.refereeProfiles,
      } as Record<string, unknown>
    )[role] as Model<{ userId: string }> | undefined;
    if (!model) return {};
    const doc = await guardedRead(model.findOne({ userId }).select('-_id -userId -createdAt -updatedAt -__v').lean<Record<string, unknown>>().exec());
    if (!doc) return {};
    return Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, v instanceof Date ? isoDate(v) : v]));
  }

  // ---------------------------------------------------------------- status

  async changeStatus(actor: AdminActor, id: string, dto: ChangeStatusDto, ip?: string): Promise<UserDetailDto> {
    await this.limit(actor, 'mutate');
    const user = await this.loadTarget(id);
    if (id === actor.id) throw new AppError('SELF_ACTION_FORBIDDEN', 409);
    if (isStaffRole(user.role!) && actor.role !== 'super_admin') throw new AppError('FORBIDDEN_POLICY', 403);

    const to = dto.to as AccountStatus;
    const unblocking = user.status === 'blocked' && to === 'approved';
    const reason = dto.reason?.trim() ? dto.reason.trim() : undefined;
    if ((REASON_REQUIRED_TO.includes(to) || unblocking) && !reason) throw validation(['reason']);

    const from = await this.usersService.setStatus(id, to, { id: actor.id, role: actor.role }, reason);
    await this.audit.record({
      actorId: actor.id, actorRole: actor.role, action: 'user.status_change', targetType: 'user', targetId: id, meta: { from, to }, ...(ip ? { ip } : {}),
    });

    if (to === 'suspended' || to === 'blocked') {
      try {
        await this.sessions.revokeAll(id);
      } catch {
        // The auth guard re-reads the status on every request, so the account is locked out regardless; surface for ops.
        this.logger.error('session revocation failed after status change (Redis unavailable); account is still locked out by the status check');
      }
    }
    await this.notify(id, from, to, reason);

    return this.buildDetail(actor, id, await this.loadTarget(id));
  }

  private async notify(id: string, from: AccountStatus, to: AccountStatus, reason: string | undefined): Promise<void> {
    if (from !== 'pending_review') return;
    try {
      if (to === 'approved') await this.notifier.registrationApproved(id);
      else if (to === 'rejected') await this.notifier.registrationRejected(id, reason ?? '');
    } catch {
      this.logger.error('user notification failed');
    }
  }

  // ---------------------------------------------------------------- patch

  async patch(actor: AdminActor, id: string, dto: PatchUserDto, ip?: string): Promise<UserDetailDto> {
    await this.limit(actor, 'mutate');
    const user = await this.loadTarget(id);
    if (isStaffRole(user.role!) && actor.role !== 'super_admin') throw new AppError('FORBIDDEN_POLICY', 403);

    const given = PATCH_ORDER.filter((k) => dto[k] !== undefined && dto[k] !== null);
    if (given.length === 0) throw validation(['body']);
    const bad: string[] = [];
    const set: Record<string, unknown> = {};

    for (const k of ['firstName', 'lastName'] as const) {
      if (dto[k] === undefined) continue;
      const v = dto[k].normalize('NFC').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim();
      if (v.length < 2 || v.length > 60 || !NAME_RE.test(v)) bad.push(k);
      else set[k] = v;
    }
    if (dto.birthDate !== undefined) {
      const d = parseBirthDate(dto.birthDate);
      if (d) set.birthDate = d;
      else bad.push('birthDate');
    }
    if (dto.gender !== undefined) set.gender = dto.gender;

    const effProvince = dto.provinceId ?? user.provinceId;
    if (dto.provinceId !== undefined && !(await guardedRead(this.provinces.exists({ _id: dto.provinceId }).exec()))) bad.push('provinceId');
    else if (dto.provinceId !== undefined) set.provinceId = dto.provinceId;
    if (dto.cityId !== undefined) {
      const c = await guardedRead(this.cities.findById(dto.cityId).select('provinceId').lean<{ provinceId: { toString(): string } }>().exec());
      if (!c) bad.push('cityId');
      else if (!effProvince || c.provinceId.toString() !== effProvince) bad.push(dto.provinceId === undefined ? 'cityId' : 'provinceId');
      else set.cityId = dto.cityId;
    } else if (dto.provinceId !== undefined && user.cityId && !bad.includes('provinceId')) {
      const c = await guardedRead(this.cities.findById(user.cityId).select('provinceId').lean<{ provinceId: { toString(): string } }>().exec());
      if (!c || c.provinceId.toString() !== dto.provinceId) bad.push('cityId'); // the stored city would no longer belong to the new province
    }
    if (dto.sportId !== undefined) {
      if (await guardedRead(this.sports.exists({ _id: dto.sportId }).exec())) set.sportId = dto.sportId;
      else bad.push('sportId');
    }
    if (bad.length) throw validation([...new Set(bad)]);

    if (set.firstName !== undefined || set.lastName !== undefined) {
      Object.assign(set, nameSearchKeys((set.firstName as string | undefined) ?? user.firstName, (set.lastName as string | undefined) ?? user.lastName));
    }
    const r = await guardedRead(this.users.updateOne({ _id: id }, { $set: set }).exec());
    if (r.matchedCount !== 1) throw new AppError('USER_NOT_FOUND', 404);
    await this.audit.record({
      actorId: actor.id, actorRole: actor.role, action: 'user.update', targetType: 'user', targetId: id, meta: { fields: given }, ...(ip ? { ip } : {}),
    });
    return this.buildDetail(actor, id, await this.loadTarget(id));
  }

  private async limit(actor: AdminActor, kind: 'search' | 'detail' | 'mutate'): Promise<void> {
    const hit = await this.limiter.hit(`admin:users:${kind}:${actor.id}`, ADMIN_USER_LIMITS[kind], ADMIN_USER_LIMITS.windowSeconds);
    if (!hit.allowed) throw new AppError('RATE_LIMITED', 429, { retryAfterSeconds: hit.retryAfterSeconds });
  }
}
