import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type QueryFilter, type Model, Types, isValidObjectId } from 'mongoose';
import { NotificationType, SpaceStatus, normalizePersianText } from '@seko/shared';
import type { SpaceCard, SpaceDto, SpaceInput, SpacePatch, SpaceSearchQuery } from '@seko/shared';
import { Space, type SpaceDocument } from './space.schema.js';
import { SportClub } from '../sport-clubs/sport-club.schema.js';
import type { UserDocument } from '../users/user.schema.js';
import { FilesService } from '../files/files.service.js';
import { ReferenceService } from '../reference/reference.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AuditService } from '../audit/audit.service.js';
import { AppException } from '../common/errors.js';

const notFound = () => new AppException('SPACE_NOT_FOUND', 'فضای تمرینی یافت نشد.', 404);
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const imageUrl = (fileId: string) => `/api/v1/public/files/${fileId}`;
/** Changing any of these sends a published space back to the approval queue. */
const MODERATED = ['name', 'description', 'imageFileIds', 'address', 'sportId', 'equipment'] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

@Injectable()
export class SpacesService {
  constructor(
    @InjectModel(Space.name) private readonly spaces: Model<Space>,
    @InjectModel(SportClub.name) private readonly clubs: Model<SportClub>,
    private readonly files: FilesService,
    private readonly ref: ReferenceService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  private record(actorId: string, action: string, id: string, changes?: Record<string, { before: unknown; after: unknown }>) {
    return this.audit.record({ actorId, actorRole: 'super_admin', action, entity: 'space', entityId: id, changes });
  }

  // ── dto ────────────────────────────────────────────────────────────────

  toDto(s: SpaceDocument, opts: { owner?: boolean } = {}): SpaceDto {
    return {
      id: s.id,
      ownerKind: s.ownerKind,
      ownerName: s.ownerName,
      clubName: s.clubName,
      status: s.status,
      rejectionReason: s.rejectionReason,
      name: s.name,
      sportId: s.sportId,
      description: s.description,
      address: s.address,
      provinceId: s.provinceId,
      cityId: s.cityId,
      location: s.location ? { lat: s.location.lat, lng: s.location.lng } : undefined,
      ...(opts.owner ? { imageFileIds: [...s.imageFileIds] } : {}),
      imageUrls: s.imageFileIds.map(imageUrl),
      equipment: [...s.equipment],
      capacity: s.capacity,
      pricingType: s.pricingType,
      basePrice: s.basePrice,
      schedule: s.schedule.map((w) => ({ day: w.day, start: w.start, end: w.end })),
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
    };
  }

  /** Public detail: no rejection reason, no owner contact or internal ids (owner display name only). */
  private publicDto(s: SpaceDocument): SpaceDto {
    const dto = this.toDto(s);
    delete dto.rejectionReason;
    return dto;
  }

  private card(s: SpaceDocument): SpaceCard {
    const first = s.imageFileIds[0];
    return { id: s.id, name: s.name, clubName: s.clubName, sportId: s.sportId, cityId: s.cityId, imageUrl: first ? imageUrl(first) : undefined, pricingType: s.pricingType, basePrice: s.basePrice, capacity: s.capacity };
  }

  // ── validation helpers ─────────────────────────────────────────────────

  private async validate(owner: Types.ObjectId, p: Partial<SpaceInput>) {
    if (p.sportId !== undefined && !this.ref.isValidDiscipline(p.sportId, owner)) {
      throw new AppException('INVALID_DISCIPLINE', 'رشتهٔ ورزشی انتخاب‌شده معتبر نیست.', 400);
    }
    if (p.provinceId && p.cityId && !this.ref.isValidCity(p.provinceId, p.cityId)) {
      throw new AppException('INVALID_LOCATION', 'استان یا شهر انتخاب‌شده معتبر نیست.', 400);
    }
    if (p.imageFileIds) {
      await this.files.assertOwned(p.imageFileIds, owner);
      const found = await this.files.findMany(p.imageFileIds);
      if (found.length !== new Set(p.imageFileIds).size || found.some((f) => f.kind !== 'photo')) {
        throw new AppException('FILE_NOT_OWNED', 'تصویر انتخاب‌شده معتبر نیست. دوباره بارگذاری کنید.', 400);
      }
    }
  }

  // ── owner ──────────────────────────────────────────────────────────────

  async create(user: UserDocument, input: SpaceInput): Promise<SpaceDto> {
    const isManager = user.roles.some((r) => r.role === 'club_manager' && r.status === 'approved');
    let club: { _id: Types.ObjectId; name: string } | null = null;
    if (isManager) {
      club = await this.clubs.findOne({ managerId: user._id }).select('name').lean<{ _id: Types.ObjectId; name: string }>().exec();
      if (!club) throw new AppException('CLUB_PROFILE_REQUIRED', 'ابتدا مشخصات باشگاه را ثبت کنید.', 403);
    } else if (!user.roles.some((r) => r.role === 'coach' && r.status === 'approved')) {
      throw new AppException('FORBIDDEN', 'فقط مدیر باشگاه یا مربی تأییدشده می‌تواند فضا ثبت کند.', 403);
    }
    await this.validate(user._id, input);
    const ownerName = [user.firstName, user.lastName].filter(Boolean).join(' ') || 'کاربر';
    const doc = await this.spaces.create({
      ...input,
      ownerId: user._id,
      ownerKind: club ? 'club' : 'coach',
      clubId: club?._id,
      ownerName,
      clubName: club?.name,
      status: SpaceStatus.Pending,
      searchName: normalizePersianText(`${input.name} ${club?.name ?? ownerName}`),
    });
    await this.files.publishPhotos(input.imageFileIds);
    return this.toDto(doc, { owner: true });
  }

  private async mine(user: UserDocument, id: string): Promise<SpaceDocument> {
    const s = isValidObjectId(id) ? await this.spaces.findOne({ _id: id, ownerId: user._id }).exec() : null;
    if (!s) throw notFound();
    return s;
  }

  async listMine(user: UserDocument): Promise<SpaceDto[]> {
    const rows = await this.spaces.find({ ownerId: user._id }).sort({ createdAt: -1 }).exec();
    return rows.map((s) => this.toDto(s, { owner: true }));
  }

  async getMine(user: UserDocument, id: string): Promise<SpaceDto> {
    return this.toDto(await this.mine(user, id), { owner: true });
  }

  async update(user: UserDocument, id: string, patch: SpacePatch): Promise<SpaceDto> {
    return this.applyPatch(await this.mine(user, id), patch, false);
  }

  private async applyPatch(s: SpaceDocument, patch: SpacePatch, isAdmin: boolean): Promise<SpaceDto> {
    await this.validate(s.ownerId, { ...patch, provinceId: patch.provinceId ?? s.provinceId, cityId: patch.cityId ?? s.cityId });
    const moderated = MODERATED.some((k) => k in patch && !same(patch[k], s[k]));
    s.set(patch);
    if (patch.name !== undefined) s.searchName = normalizePersianText(`${s.name} ${s.clubName ?? s.ownerName}`);
    if (!isAdmin && moderated && s.status === SpaceStatus.Published) {
      s.status = SpaceStatus.Pending;
      s.publishedAt = undefined;
    }
    await s.save();
    if (patch.imageFileIds) await this.files.publishPhotos(patch.imageFileIds);
    return this.toDto(s, { owner: true });
  }

  async setActive(user: UserDocument, id: string, active: boolean): Promise<SpaceDto> {
    return this.toggle(await this.mine(user, id), active);
  }

  private async toggle(s: SpaceDocument, active: boolean): Promise<SpaceDto> {
    const [from, to] = active ? [SpaceStatus.Inactive, SpaceStatus.Published] : [SpaceStatus.Published, SpaceStatus.Inactive];
    const res = await this.spaces.updateOne({ _id: s._id, status: from }, { $set: { status: to } });
    if (!res.modifiedCount) {
      throw new AppException('SPACE_STATE_CONFLICT', active ? 'فقط فضای غیرفعال را می‌توان فعال کرد.' : 'فقط فضای منتشرشده را می‌توان غیرفعال کرد.', 409);
    }
    s.status = to;
    return this.toDto(s, { owner: true });
  }

  // ── admin ──────────────────────────────────────────────────────────────

  async adminList(q: { status?: SpaceStatus; q?: string; page: number; pageSize: number }) {
    const filter: QueryFilter<Space> = {};
    if (q.status) filter.status = q.status;
    if (q.q) filter.searchName = { $regex: escapeRegex(normalizePersianText(q.q)), $options: 'i' };
    const [rows, total, pendingCount] = await Promise.all([
      this.spaces.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).exec(),
      this.spaces.countDocuments(filter),
      this.spaces.countDocuments({ status: SpaceStatus.Pending }),
    ]);
    return { items: rows.map((s) => this.toDto(s, { owner: true })), total, page: q.page, pageSize: q.pageSize, pendingCount };
  }

  private async any(id: string): Promise<SpaceDocument> {
    const s = isValidObjectId(id) ? await this.spaces.findById(id).exec() : null;
    if (!s) throw notFound();
    return s;
  }

  async adminGet(id: string) {
    return this.toDto(await this.any(id), { owner: true });
  }

  async approve(id: string, actorId: string): Promise<SpaceDto> {
    const s = await this.any(id);
    const res = await this.spaces.updateOne(
      { _id: s._id, status: SpaceStatus.Pending },
      { $set: { status: SpaceStatus.Published, publishedAt: new Date() }, $unset: { rejectionReason: '' } },
    );
    if (!res.modifiedCount) throw new AppException('SPACE_STATE_CONFLICT', 'فقط فضای در انتظار تأیید را می‌توان تأیید کرد.', 409);
    await this.record(actorId, 'space.approve', id, { status: { before: 'pending', after: 'published' } });
    await this.notifyOwner(s, `فضای «${s.name}» تأیید و منتشر شد.`);
    return this.adminGet(id);
  }

  async reject(id: string, reason: string, actorId: string): Promise<SpaceDto> {
    const s = await this.any(id);
    const res = await this.spaces.updateOne({ _id: s._id, status: SpaceStatus.Pending }, { $set: { status: SpaceStatus.Rejected, rejectionReason: reason } });
    if (!res.modifiedCount) throw new AppException('SPACE_STATE_CONFLICT', 'فقط فضای در انتظار تأیید را می‌توان رد کرد.', 409);
    await this.record(actorId, 'space.reject', id, { status: { before: 'pending', after: 'rejected' }, rejectionReason: { before: null, after: reason } });
    await this.notifyOwner(s, `فضای «${s.name}» رد شد: ${reason}`);
    return this.adminGet(id);
  }

  async adminSetActive(id: string, active: boolean, actorId: string): Promise<SpaceDto> {
    const dto = await this.toggle(await this.any(id), active);
    await this.record(actorId, active ? 'space.activate' : 'space.deactivate', id, { status: { before: active ? 'inactive' : 'published', after: active ? 'published' : 'inactive' } });
    return dto;
  }

  async adminEdit(id: string, patch: SpacePatch, actorId: string): Promise<SpaceDto> {
    const s = await this.any(id);
    const changes: Record<string, { before: unknown; after: unknown }> = {};
    for (const [k, v] of Object.entries(patch)) if (!same((s as unknown as Record<string, unknown>)[k], v)) changes[k] = { before: (s as unknown as Record<string, unknown>)[k] ?? null, after: v };
    const dto = await this.applyPatch(s, patch, true);
    await this.record(actorId, 'space.edit', id, changes);
    return dto;
  }

  private notifyOwner(s: SpaceDocument, title: string) {
    return this.notifications
      .notify(s.ownerId, { type: NotificationType.SpaceStatusChanged, title, link: '/spaces/mine', data: { spaceId: s.id } })
      .catch(() => undefined);
  }

  // ── public ─────────────────────────────────────────────────────────────

  async search(q: SpaceSearchQuery) {
    const filter: QueryFilter<Space> = { status: SpaceStatus.Published };
    if (q.sportId) filter.sportId = q.sportId;
    if (q.cityId) filter.cityId = q.cityId;
    if (q.pricingType) filter.pricingType = q.pricingType;
    if (q.minPrice !== undefined || q.maxPrice !== undefined) {
      filter.basePrice = { ...(q.minPrice !== undefined && { $gte: q.minPrice }), ...(q.maxPrice !== undefined && { $lte: q.maxPrice }) };
    }
    if (q.day !== undefined) filter['schedule.day'] = q.day;
    if (q.q) filter.searchName = { $regex: escapeRegex(normalizePersianText(q.q)), $options: 'i' };
    const [rows, total] = await Promise.all([
      this.spaces.find(filter).sort({ publishedAt: -1, _id: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).exec(),
      this.spaces.countDocuments(filter),
    ]);
    return { items: rows.map((s) => this.card(s)), total, page: q.page, pageSize: q.pageSize };
  }

  async publicGet(id: string): Promise<SpaceDto> {
    const s = isValidObjectId(id) ? await this.spaces.findOne({ _id: id, status: SpaceStatus.Published }).exec() : null;
    if (!s) throw notFound();
    return this.publicDto(s);
  }
}
