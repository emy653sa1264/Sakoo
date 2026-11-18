import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, type Types, isValidObjectId } from 'mongoose';
import type { CertificateTemplateInput, CertificateTemplatePatch } from '@seko/shared';
import { CertificateTemplate, CertificateTemplateDocument } from './certificate-template.schema.js';
import { ProClubsService } from './pro-clubs.service.js';
import { ReferenceService } from '../reference/reference.service.js';
import { FilesService } from '../files/files.service.js';
import { AppException } from '../common/errors.js';
import type { UserDocument } from '../users/user.schema.js';

const notFound = () => new AppException('CERTIFICATE_TEMPLATE_NOT_FOUND', 'قالب گواهی یافت نشد.', 404);

export const toTemplateDto = (t: CertificateTemplateDocument, disciplineName?: string) => ({
  id: t.id as string,
  clubId: String(t.clubId),
  disciplineId: t.disciplineId,
  disciplineName: disciplineName ?? t.disciplineId,
  preset: t.preset,
  primaryColor: t.primaryColor,
  accentColor: t.accentColor,
  logoFileId: t.logoFileId ?? null,
  heading: t.heading,
  bodyText: t.bodyText ?? '',
  indicators: [...t.indicators]
    .sort((a, b) => a.order - b.order)
    .map((i) => ({ key: i.key, label: i.label, type: i.type, ...(i.unit ? { unit: i.unit } : {}), order: i.order })),
  updatedAt: (t as unknown as { updatedAt?: Date }).updatedAt,
});

/** Admin-managed default certificate templates, one per (pro club × discipline). */
@Injectable()
export class CertificateTemplatesService {
  private readonly log = new Logger('CertificateTemplates');

  constructor(
    @InjectModel(CertificateTemplate.name) private readonly templates: Model<CertificateTemplate>,
    private readonly clubs: ProClubsService,
    private readonly ref: ReferenceService,
    private readonly files: FilesService,
  ) {}

  private dto(t: CertificateTemplateDocument) {
    return toTemplateDto(t, this.ref.disciplineName(t.disciplineId));
  }

  async list(filter: { clubId?: string; disciplineId?: string }) {
    const q: Record<string, unknown> = {};
    if (filter.clubId) {
      if (!isValidObjectId(filter.clubId)) return [];
      q.clubId = filter.clubId;
    }
    if (filter.disciplineId) q.disciplineId = filter.disciplineId;
    return (await this.templates.find(q).sort({ createdAt: 1 }).exec()).map((t) => this.dto(t));
  }

  /** The default template for a membership's club + discipline, or null (certificates then use the plain classic look). */
  forClubDiscipline(clubId: Types.ObjectId, disciplineId: string): Promise<CertificateTemplateDocument | null> {
    return this.templates.findOne({ clubId, disciplineId }).exec();
  }

  async create(input: CertificateTemplateInput, admin: UserDocument) {
    await this.clubs.findById(input.clubId);
    if (!this.ref.isValidDiscipline(input.disciplineId)) throw new AppException('VALIDATION_ERROR', 'رشتهٔ انتخاب‌شده معتبر نیست.', 400);
    await this.assertLogo(input.logoFileId);
    try {
      const t = await this.templates.create({ ...input, createdBy: admin._id, updatedBy: admin._id });
      this.log.log(`template ${t.id} created for club ${input.clubId}/${input.disciplineId} by ${String(admin._id)}`);
      return this.dto(t);
    } catch (e) {
      if ((e as { code?: number }).code === 11000) {
        throw new AppException('CERTIFICATE_TEMPLATE_EXISTS', 'برای این کلوب و رشته قبلاً قالب ساخته شده است.', 409);
      }
      throw e;
    }
  }

  async update(id: string, patch: CertificateTemplatePatch, admin: UserDocument) {
    const t = await this.find(id);
    if (patch.logoFileId !== undefined) await this.assertLogo(patch.logoFileId);
    t.set({ ...patch, updatedBy: admin._id });
    await t.save();
    this.log.log(`template ${t.id} updated by ${String(admin._id)}: ${Object.keys(patch).join(',')}`);
    return this.dto(t);
  }

  /** Deleting never touches issued certificates: they carry their own snapshot. */
  async remove(id: string, admin: UserDocument) {
    const t = await this.find(id);
    await t.deleteOne();
    this.log.log(`template ${t.id} deleted by ${String(admin._id)}`);
    return { ok: true };
  }

  private async find(id: string) {
    const t = isValidObjectId(id) ? await this.templates.findById(id).exec() : null;
    if (!t) throw notFound();
    return t;
  }

  private async assertLogo(fileId: string | null | undefined) {
    if (!fileId) return;
    const [file] = await this.files.findMany([fileId]);
    if (!file || file.kind !== 'photo') throw new AppException('VALIDATION_ERROR', 'تصویر لوگو معتبر نیست.', 400);
    await this.files.publishPhotos([fileId]);
  }
}
