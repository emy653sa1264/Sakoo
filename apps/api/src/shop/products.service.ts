import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { normalizePersianText } from '@seko/shared';
import { Product, ProductDocument } from './shop.schema.js';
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

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const notFound = () => new AppException('PRODUCT_NOT_FOUND', 'محصول یافت نشد.', 404);
const slugTaken = () => new AppException('SLUG_TAKEN', 'این نامک قبلاً استفاده شده است.', 409);
const isDup = (e: unknown) => (e as { code?: number })?.code === 11000;

@Injectable()
export class ProductsService {
  constructor(
    @InjectModel(Product.name) private readonly products: Model<Product>,
    private readonly files: FilesService,
  ) {}

  private async checkImages(ids: string[] | undefined, admin: UserDocument) {
    if (!ids?.length) return;
    await this.files.assertOwned(ids, admin._id);
    await this.files.publishPhotos(ids);
  }

  async create(admin: UserDocument, input: ProductInput) {
    await this.checkImages(input.imageFileIds, admin);
    try {
      return await this.products.create({ ...input, imageFileIds: input.imageFileIds.map((i) => new Types.ObjectId(i)) });
    } catch (e) {
      throw isDup(e) ? slugTaken() : e;
    }
  }

  async update(admin: UserDocument, id: string, patch: Partial<ProductInput>) {
    await this.checkImages(patch.imageFileIds, admin);
    const set: Record<string, unknown> = { ...patch };
    if (patch.imageFileIds) set.imageFileIds = patch.imageFileIds.map((i) => new Types.ObjectId(i));
    try {
      const p = isValidObjectId(id) ? await this.products.findByIdAndUpdate(id, { $set: set }, { returnDocument: 'after' }) : null;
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

  async list(opts: { q?: string; category?: string; page: number; limit: number; activeOnly: boolean }) {
    const filter: Record<string, unknown> = {};
    if (opts.activeOnly) filter.active = true;
    if (opts.category) filter.category = normalizePersianText(opts.category);
    if (opts.q?.trim()) filter.title = { $regex: escapeRegex(normalizePersianText(opts.q)), $options: 'i' };
    const [items, total] = await Promise.all([
      this.products.find(filter).sort({ createdAt: -1, _id: -1 }).skip((opts.page - 1) * opts.limit).limit(opts.limit),
      this.products.countDocuments(filter),
    ]);
    return { items, total, page: opts.page, limit: opts.limit };
  }

  categories(): Promise<string[]> {
    return this.products.distinct('category', { active: true });
  }

  async bySlug(slug: string): Promise<ProductDocument> {
    const p = await this.products.findOne({ slug, active: true });
    if (!p) throw notFound();
    return p;
  }

  findActive(ids: Types.ObjectId[]) {
    return this.products.find({ _id: { $in: ids }, active: true });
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
