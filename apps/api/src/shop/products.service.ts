import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { normalizePersianText } from '@seko/shared';
import { Product, ProductDocument, type SellerRef } from './shop.schema.js';
import { StoresService } from './stores.service.js';
import { FilesService } from '../files/files.service.js';
import { AppException } from '../common/errors.js';
import type { UserDocument } from '../users/user.schema.js';

export interface ProductInput {
  title: string;
  slug: string;
  description: string;
  price: number;
  category: string;
  imageFileIds: string[];
  stock: number;
  active: boolean;
}

/** Whose products a list shows: one seller (ObjectId), SEKO's own shop ('seko'), or everyone (undefined). */
export type SellerScope = Types.ObjectId | 'seko' | undefined;

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const notFound = () => new AppException('PRODUCT_NOT_FOUND', 'محصول یافت نشد.', 404);
const slugTaken = () => new AppException('SLUG_TAKEN', 'این نامک قبلاً استفاده شده است.', 409);
const isDup = (e: unknown) => (e as { code?: number })?.code === 11000;

@Injectable()
export class ProductsService {
  constructor(
    @InjectModel(Product.name) private readonly products: Model<Product>,
    private readonly files: FilesService,
    private readonly stores: StoresService,
  ) {}

  /** Images must be the caller's own uploads (admin for SEKO products, the seller for theirs). */
  private async checkImages(ids: string[] | undefined, owner: UserDocument) {
    if (!ids?.length) return;
    await this.files.assertOwned(ids, owner._id);
    await this.files.publishPhotos(ids);
  }

  /** `sellerId` absent = a SEKO product (admin); present = the caller's own store product. */
  async create(owner: UserDocument, input: ProductInput, sellerId?: Types.ObjectId) {
    await this.checkImages(input.imageFileIds, owner);
    try {
      return await this.products.create({
        ...input,
        imageFileIds: input.imageFileIds.map((i) => new Types.ObjectId(i)),
        ...(sellerId ? { sellerId } : {}),
      });
    } catch (e) {
      throw isDup(e) ? slugTaken() : e;
    }
  }

  /**
   * Admin: any product. Switching a seller's product off marks it admin-disabled (the seller cannot turn it back on);
   * switching it on clears that.
   */
  async update(admin: UserDocument, id: string, patch: Partial<ProductInput>) {
    await this.checkImages(patch.imageFileIds, admin);
    const set: Record<string, unknown> = { ...patch };
    if (patch.imageFileIds) set.imageFileIds = patch.imageFileIds.map((i) => new Types.ObjectId(i));
    if (patch.active !== undefined) set.adminDisabled = !patch.active;
    return this.apply(isValidObjectId(id) ? { _id: id } : null, set);
  }

  /** Seller: only their own products (anything else is 404, never 403, so ids cannot be probed). */
  async updateOwn(seller: UserDocument, id: string, patch: Partial<ProductInput>) {
    const filter = isValidObjectId(id) ? { _id: new Types.ObjectId(id), sellerId: seller._id } : null;
    const current = filter ? await this.products.findOne(filter) : null;
    if (!current) throw notFound();
    if (patch.active && current.adminDisabled) {
      throw new AppException('PRODUCT_BLOCKED', 'این محصول توسط مدیر سایت غیرفعال شده است و فقط مدیر می‌تواند آن را فعال کند.', 409);
    }
    await this.checkImages(patch.imageFileIds, seller);
    const set: Record<string, unknown> = { ...patch };
    if (patch.imageFileIds) set.imageFileIds = patch.imageFileIds.map((i) => new Types.ObjectId(i));
    return this.apply(filter, set);
  }

  private async apply(filter: Record<string, unknown> | null, set: Record<string, unknown>) {
    try {
      const p = filter ? await this.products.findOneAndUpdate(filter, { $set: set }, { returnDocument: 'after' }) : null;
      if (!p) throw notFound();
      return p;
    } catch (e) {
      throw isDup(e) ? slugTaken() : e;
    }
  }

  async remove(id: string) {
    const r = isValidObjectId(id) ? await this.products.deleteOne({ _id: id }) : { deletedCount: 0 };
    if (!r.deletedCount) throw notFound();
  }

  /** Filter for what the public may see/buy: active products whose store (if any) is active. */
  private async publicFilter(): Promise<Record<string, unknown>> {
    const hidden = await this.stores.inactiveOwnerIds();
    return { active: true, ...(hidden.length ? { sellerId: { $nin: hidden } } : {}) };
  }

  async list(opts: { q?: string; category?: string; page: number; limit: number; activeOnly: boolean; seller?: SellerScope }) {
    const filter: Record<string, unknown> = opts.activeOnly ? await this.publicFilter() : {};
    if (opts.seller === 'seko') filter.sellerId = { $exists: false };
    else if (opts.seller) filter.sellerId = opts.activeOnly && filter.sellerId ? { ...(filter.sellerId as object), $eq: opts.seller } : opts.seller;
    if (opts.category) filter.category = normalizePersianText(opts.category);
    if (opts.q?.trim()) filter.title = { $regex: escapeRegex(normalizePersianText(opts.q)), $options: 'i' };
    const [items, total] = await Promise.all([
      this.products.find(filter).sort({ createdAt: -1, _id: -1 }).skip((opts.page - 1) * opts.limit).limit(opts.limit),
      this.products.countDocuments(filter),
    ]);
    return { items, total, page: opts.page, limit: opts.limit };
  }

  async categories(): Promise<string[]> {
    return this.products.distinct('category', await this.publicFilter());
  }

  async bySlug(slug: string): Promise<ProductDocument> {
    const p = await this.products.findOne({ slug, ...(await this.publicFilter()) });
    if (!p) throw notFound();
    return p;
  }

  async findActive(ids: Types.ObjectId[]) {
    return this.products.find({ _id: { $in: ids }, ...(await this.publicFilter()) });
  }

  countBySeller(sellerIds: Types.ObjectId[]) {
    return this.products.aggregate<{ _id: Types.ObjectId; n: number }>([
      { $match: { sellerId: { $in: sellerIds } } },
      { $group: { _id: '$sellerId', n: { $sum: 1 } } },
    ]);
  }

  /** Store name and slug for each seller among `products` (SEKO products have none). */
  async sellersOf(products: { sellerId?: Types.ObjectId | null }[]): Promise<Map<string, SellerRef>> {
    const ids = [...new Set(products.map((p) => p.sellerId).filter((x): x is Types.ObjectId => !!x).map(String))];
    const stores = await this.stores.byOwners(ids.map((i) => new Types.ObjectId(i)));
    return new Map(stores.map((s) => [String(s.ownerId), { name: s.name, slug: s.slug }]));
  }

  /** Atomically takes `qty` units; false if not enough stock (or the product was deactivated). */
  async reserve(id: Types.ObjectId, qty: number): Promise<boolean> {
    const r = await this.products.updateOne({ _id: id, active: true, stock: { $gte: qty } }, { $inc: { stock: -qty } });
    return r.modifiedCount === 1;
  }

  async release(id: Types.ObjectId, qty: number) {
    await this.products.updateOne({ _id: id }, { $inc: { stock: qty } });
  }
}
