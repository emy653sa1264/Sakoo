import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { normalizePersianText } from '@seko/shared';
import { Store, StoreDocument } from './store.schema.js';
import { FilesService } from '../files/files.service.js';
import { ReferenceService } from '../reference/reference.service.js';
import { AppException } from '../common/errors.js';

export interface StoreInit {
  ownerId: Types.ObjectId;
  name: string;
  description?: string;
  logoFileId?: string;
  provinceId: string;
  cityId: string;
}
export interface StorePatch {
  name?: string;
  description?: string;
  logoFileId?: string;
  provinceId?: string;
  cityId?: string;
}

export interface StoreTerms {
  active?: boolean;
  commissionPercent?: number | null;
  contractNumber?: string;
  contractDate?: string;
  contractFileId?: string;
}

const notFound = () => new AppException('STORE_NOT_FOUND', 'فروشگاه یافت نشد.', 404);
const isDup = (e: unknown) => (e as { code?: number })?.code === 11000;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Store name → URL slug (Persian/Latin letters and digits joined by single hyphens), at most 50 characters. */
export function slugify(name: string): string {
  return normalizePersianText(name)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
}

@Injectable()
export class StoresService {
  constructor(
    @InjectModel(Store.name) private readonly stores: Model<Store>,
    private readonly files: FilesService,
    private readonly ref: ReferenceService,
  ) {}

  /** Creates the owner's store (returns the existing one if any); the slug comes from the name, suffixed when taken. */
  async createFor(init: StoreInit): Promise<StoreDocument> {
    const existing = await this.stores.findOne({ ownerId: init.ownerId });
    if (existing) return existing;
    const base = slugify(init.name) || 'store';
    const tail = String(init.ownerId).slice(-6);
    const candidates = [base, `${base}-${tail}`, ...Array.from({ length: 5 }, (_, i) => `${base}-${tail}-${i + 2}`)];
    for (const slug of candidates) {
      try {
        return await this.stores.create({
          ownerId: init.ownerId,
          name: init.name,
          slug,
          description: init.description ?? '',
          ...(init.logoFileId ? { logoFileId: new Types.ObjectId(init.logoFileId) } : {}),
          provinceId: init.provinceId,
          cityId: init.cityId,
          active: true,
        });
      } catch (e) {
        if (!isDup(e)) throw e;
        const mine = await this.stores.findOne({ ownerId: init.ownerId });
        if (mine) return mine;
      }
    }
    throw new AppException('INTERNAL_ERROR', 'ساخت فروشگاه ممکن نشد.', 500);
  }

  async mine(ownerId: Types.ObjectId): Promise<StoreDocument> {
    const s = await this.stores.findOne({ ownerId });
    if (!s) throw notFound();
    return s;
  }

  async update(ownerId: Types.ObjectId, patch: StorePatch): Promise<StoreDocument> {
    const store = await this.mine(ownerId);
    const provinceId = patch.provinceId ?? store.provinceId;
    const cityId = patch.cityId ?? store.cityId;
    if ((patch.provinceId || patch.cityId) && !this.ref.isValidCity(provinceId, cityId)) {
      throw new AppException('INVALID_LOCATION', 'شهر انتخاب‌شده با استان مطابقت ندارد.', 422);
    }
    const set: Record<string, unknown> = { provinceId, cityId };
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.description !== undefined) set.description = patch.description;
    if (patch.logoFileId) {
      await this.files.assertOwned([patch.logoFileId], ownerId);
      await this.files.publishPhotos([patch.logoFileId]);
      set.logoFileId = new Types.ObjectId(patch.logoFileId);
    }
    return (await this.stores.findOneAndUpdate({ _id: store._id }, { $set: set }, { returnDocument: 'after' }))!;
  }

  /** A suspended seller must not keep selling: their store closes (reopening is the admin's deliberate choice). */
  async closeForOwner(ownerId: Types.ObjectId): Promise<void> {
    await this.stores.updateOne({ ownerId }, { $set: { active: false } });
  }

  /** The admin's record of the signed contract. The commission applies to orders paid from now on. */
  async setTerms(id: string, terms: StoreTerms, adminId: Types.ObjectId): Promise<StoreDocument> {
    const { commissionPercent, contractFileId, ...rest } = terms;
    const set: Record<string, unknown> = { ...rest };
    const unset: Record<string, 1> = {};
    if (commissionPercent === null) unset.commissionPercent = 1;
    else if (commissionPercent !== undefined) set.commissionPercent = commissionPercent;
    if (contractFileId) {
      await this.files.assertOwned([contractFileId], adminId);
      set.contractFileId = new Types.ObjectId(contractFileId);
    }
    const s = isValidObjectId(id) ? await this.stores.findByIdAndUpdate(id, { $set: set, $unset: unset }, { returnDocument: 'after' }) : null;
    if (!s) throw notFound();
    return s;
  }

  async activeBySlug(slug: string): Promise<StoreDocument> {
    const s = await this.stores.findOne({ slug, active: true });
    if (!s) throw notFound();
    return s;
  }

  byOwners(ownerIds: Types.ObjectId[]): Promise<StoreDocument[]> {
    return ownerIds.length ? this.stores.find({ ownerId: { $in: ownerIds } }).exec() : Promise.resolve([]);
  }

  /** Owners of deactivated stores: their products are hidden from the shop. */
  async inactiveOwnerIds(): Promise<Types.ObjectId[]> {
    return (await this.stores.find({ active: false }, { ownerId: 1 }).lean()).map((s) => s.ownerId);
  }

  async list(page: number, limit: number, q?: string) {
    const filter: Record<string, unknown> = {};
    if (q?.trim()) filter.name = { $regex: escapeRegex(normalizePersianText(q)), $options: 'i' };
    const [items, total] = await Promise.all([
      this.stores.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
      this.stores.countDocuments(filter),
    ]);
    return { items, total, page, limit };
  }

  cityName(id: string) {
    return this.ref.cityName(id) ?? '';
  }
}
