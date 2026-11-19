import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Model, Types } from 'mongoose';
import { buildCertificateCode, checkIndicatorValue, formatCertificateCode, normalizeCertificateCode, type CertificateIndicatorValue, type CertificateIssueInput, type CertificateTheme } from '@seko/shared';
import { Certificate, CertificateDocument, Counter } from './certificate.schema.js';
import { ClubEvents } from './membership.schema.js';
import { MembershipsService, invalidStatus } from './memberships.service.js';
import { CertificateTemplatesService } from './certificate-templates.service.js';
import { ReferenceService } from '../reference/reference.service.js';
import type { UserDocument } from '../users/user.schema.js';
import { AppException } from '../common/errors.js';
import { env } from '../config/env.js';
import { User } from '../users/user.schema.js';
import { jalali, tehranDate } from '../training/tehran.js';

const notFound = () => new AppException('CERTIFICATE_NOT_FOUND', 'گواهی با این شماره یافت نشد.', 404);

/** URL encoded in the certificate QR code; opens the public verification page. */
export const qrPayload = (code: string) => `${env().WEB_ORIGIN}/verify-certificate/${encodeURIComponent(code)}`;

export const toCertificateDto = (c: CertificateDocument) => ({
  code: c.code,
  status: c.status,
  holderName: c.holderName,
  clubTitle: c.clubTitle,
  clubSlug: c.clubSlug,
  disciplineId: c.disciplineId,
  discipline: c.disciplineName,
  level: c.level,
  issuedAt: c.issuedAt,
  qrPayload: qrPayload(c.code),
  ...(c.theme ? { theme: c.theme } : {}),
  ...(c.indicators?.length ? { indicators: c.indicators } : {}),
  ...(c.status === 'revoked' ? { revokedAt: c.revokedAt } : {}),
});

@Injectable()
export class CertificatesService {
  constructor(
    @InjectModel(Certificate.name) private readonly certificates: Model<Certificate>,
    @InjectModel(Counter.name) private readonly counters: Model<Counter>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly memberships: MembershipsService,
    private readonly ref: ReferenceService,
    private readonly events: EventEmitter2,
    private readonly templates: CertificateTemplatesService,
  ) {}

  async issue(membershipId: string, admin: UserDocument, input: CertificateIssueInput = { indicatorValues: {} }) {
    const m = await this.memberships.findById(membershipId);
    if (m.status !== 'approved') throw invalidStatus();
    const club = (await this.memberships.clubsById([m.clubId])).get(String(m.clubId));
    if (!club) throw invalidStatus();
    const { theme, indicators } = await this.snapshotTemplate(club._id, m.disciplineId, input.indicatorValues);

    // Standard number SITE-CLUB-NATIONALID-JALALIYEAR; a holder without a national id keeps the legacy sequence number.
    const holder = await this.users.findById(m.userId).select({ nationalId: 1 }).lean();
    const nid = holder?.nationalId && /^\d{10}$/.test(holder.nationalId) ? holder.nationalId : null;
    const year = jalali(tehranDate()).y;
    let cert: CertificateDocument | undefined;
    for (let attempt = 0; !cert && attempt < 5; attempt++) {
      const counter = nid ? null : await this.counters.findOneAndUpdate({ key: `certificate:${club.certificatePrefix}` }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' }).exec();
      try {
        cert = await this.certificates.create({
          code: nid ? buildCertificateCode(club.certificatePrefix, nid, year, attempt + 1) : formatCertificateCode(club.certificatePrefix, counter!.seq),
          membershipId: m._id,
          userId: m.userId,
          clubId: club._id,
          holderName: m.holderName,
          clubTitle: club.title,
          clubSlug: club.slug,
          disciplineId: m.disciplineId,
          disciplineName: this.ref.disciplineName(m.disciplineId) ?? m.disciplineId,
          level: club.level,
          issuedAt: new Date(),
          issuedBy: admin._id,
          ...(theme ? { theme } : {}),
          ...(indicators.length ? { indicators } : {}),
        });
      } catch (e) {
        const err = e as { code?: number; keyPattern?: Record<string, unknown> };
        if (err.code !== 11000) throw e;
        if (err.keyPattern?.membershipId) throw invalidStatus(); // issued concurrently
        // code collision (e.g. a hand-numbered certificate): take the next number
      }
    }
    if (!cert) throw new AppException('CERTIFICATE_SERIAL_EXHAUSTED', 'صدور شمارهٔ گواهی ناموفق بود. دوباره تلاش کنید.', 500);

    try {
      await this.memberships.transition(m, ['approved'], {
        $set: { status: 'certificate_issued', certificateCode: cert.code },
        $push: { history: { status: 'certificate_issued', at: cert.issuedAt, note: cert.code } },
      });
    } catch (e) {
      await this.certificates.deleteOne({ _id: cert._id });
      throw e;
    }
    this.events.emit(ClubEvents.CertificateIssued, { code: cert.code, userId: String(cert.userId), membershipId: String(m._id) });
    return toCertificateDto(cert);
  }

  async verify(raw: string) {
    const c = await this.find(raw);
    return {
      valid: c.status === 'active',
      code: c.code,
      status: c.status,
      holderName: c.holderName,
      clubTitle: c.clubTitle,
      discipline: c.disciplineName,
      level: c.level,
      issuedAt: c.issuedAt,
      ...(c.indicators?.length ? { indicators: c.indicators } : {}),
    };
  }

  async mine(user: UserDocument) {
    return (await this.certificates.find({ userId: user._id }).sort({ issuedAt: -1 }).exec()).map(toCertificateDto);
  }

  async forViewer(raw: string, user: UserDocument) {
    const c = await this.find(raw);
    const isAdmin = user.roles.some((r) => r.role === 'super_admin' && r.status === 'approved');
    if (!isAdmin && !c.userId.equals(user._id)) throw new AppException('FORBIDDEN', 'به این گواهی دسترسی ندارید.', 403);
    return toCertificateDto(c);
  }

  async revoke(raw: string, reason: string) {
    const c = await this.find(raw);
    const updated = await this.certificates
      .findOneAndUpdate({ _id: c._id, status: 'active' }, { $set: { status: 'revoked', revokedAt: new Date(), revokeReason: reason } }, { returnDocument: 'after' })
      .exec();
    if (!updated) throw new AppException('CERTIFICATE_REVOKED', 'این گواهی قبلاً باطل شده است.', 409);
    return toCertificateDto(updated);
  }

  /** Validates the issuer's values against the club+discipline template and freezes theme + indicators for the certificate. */
  private async snapshotTemplate(clubId: Types.ObjectId, disciplineId: string, values: Record<string, number | string>) {
    const tpl = await this.templates.forClubDiscipline(clubId, disciplineId);
    const known = new Set((tpl?.indicators ?? []).map((i) => i.key));
    const stray = Object.keys(values).find((k) => !known.has(k));
    if (stray) throw new AppException('VALIDATION_ERROR', `شاخص «${stray}» در قالب این رشته تعریف نشده است.`, 400);
    if (!tpl) return { theme: undefined, indicators: [] as CertificateIndicatorValue[] };
    const indicators: CertificateIndicatorValue[] = [];
    for (const ind of [...tpl.indicators].sort((a, b) => a.order - b.order)) {
      if (values[ind.key] === undefined || values[ind.key] === '') continue;
      const r = checkIndicatorValue(ind, values[ind.key]);
      if ('error' in r) throw new AppException('VALIDATION_ERROR', r.error, 400);
      indicators.push({ key: ind.key, label: ind.label, type: ind.type, ...(ind.unit ? { unit: ind.unit } : {}), value: r.value });
    }
    const theme: CertificateTheme = {
      preset: tpl.preset,
      primaryColor: tpl.primaryColor,
      accentColor: tpl.accentColor,
      ...(tpl.logoFileId ? { logoFileId: tpl.logoFileId } : {}),
      heading: tpl.heading,
      ...(tpl.bodyText ? { bodyText: tpl.bodyText } : {}),
    };
    return { theme, indicators };
  }

  private async find(raw: string) {
    const code = normalizeCertificateCode(String(raw));
    // codes keep the admin's letter case (SK-k180-…), so the lookup ignores case
    const c = code ? await this.certificates.findOne({ code: { $regex: '^' + code.replace(/[^A-Z0-9-]/g, '') + '$', $options: 'i' } }).exec() : null;
    if (!c) throw notFound();
    return c;
  }
}
