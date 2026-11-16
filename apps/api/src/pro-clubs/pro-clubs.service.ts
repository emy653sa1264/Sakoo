import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, isValidObjectId } from 'mongoose';
import type { ProClubInput } from '@seko/shared';
import { ProClub, ProClubDocument } from './pro-club.schema.js';
import { Certificate } from './certificate.schema.js';
import { AppException } from '../common/errors.js';

export const clubNotFound = () => new AppException('CLUB_NOT_FOUND', 'کلوب یافت نشد.', 404);

@Injectable()
export class ProClubsService {
  constructor(
    @InjectModel(ProClub.name) private readonly clubs: Model<ProClub>,
    @InjectModel(Certificate.name) private readonly certificates: Model<Certificate>,
  ) {}

  listPublished(): Promise<ProClubDocument[]> {
    return this.clubs.find({ published: true }).sort({ createdAt: 1 }).exec();
  }

  listAll(): Promise<ProClubDocument[]> {
    return this.clubs.find().sort({ createdAt: 1 }).exec();
  }

  async findPublished(slug: string): Promise<ProClubDocument> {
    const club = await this.clubs.findOne({ slug: String(slug), published: true }).exec();
    if (!club) throw clubNotFound();
    return club;
  }

  async findById(id: string): Promise<ProClubDocument> {
    const club = isValidObjectId(id) ? await this.clubs.findById(id).exec() : null;
    if (!club) throw clubNotFound();
    return club;
  }

  async create(input: ProClubInput): Promise<ProClubDocument> {
    await this.assertUnique(input);
    return this.clubs.create(input).catch(duplicate);
  }

  /** Ids of clubs that issued at least one certificate; their certificate prefix can no longer change. */
  async prefixLockedIds(): Promise<Set<string>> {
    const ids = await this.certificates.distinct('clubId').exec();
    return new Set(ids.map(String));
  }

  async update(id: string, patch: Partial<ProClubInput>): Promise<ProClubDocument> {
    const club = await this.findById(id);
    // Issued codes carry the old prefix and the public reads the prefix as the club's; changing it would split one
    // club across two prefixes and free the old one for another club.
    if (patch.certificatePrefix && patch.certificatePrefix !== club.certificatePrefix && (await this.certificates.exists({ clubId: club._id }))) {
      throw new AppException('CERTIFICATE_PREFIX_LOCKED', 'این کلوب گواهی صادر کرده است؛ پیشوند گواهی دیگر قابل تغییر نیست.', 409);
    }
    await this.assertUnique(patch, club.id);
    club.set(patch);
    return club.save().catch(duplicate);
  }

  private async assertUnique(input: Partial<ProClubInput>, exceptId?: string) {
    const not = exceptId ? { _id: { $ne: exceptId } } : {};
    if (input.slug && (await this.clubs.exists({ slug: input.slug, ...not }))) throw slugTaken();
    if (input.certificatePrefix && (await this.clubs.exists({ certificatePrefix: input.certificatePrefix, ...not }))) throw prefixTaken();
  }
}

const slugTaken = () => new AppException('CLUB_SLUG_TAKEN', 'این نشانی برای کلوب دیگری ثبت شده است.', 409);
const prefixTaken = () => new AppException('CERTIFICATE_PREFIX_TAKEN', 'این پیشوند گواهی برای کلوب دیگری ثبت شده است.', 409);

/** Race-safe fallback when two writes pass the pre-check together. */
function duplicate(e: unknown): never {
  const err = e as { code?: number; keyPattern?: Record<string, unknown> };
  if (err.code === 11000) throw err.keyPattern?.certificatePrefix ? prefixTaken() : slugTaken();
  throw e;
}
