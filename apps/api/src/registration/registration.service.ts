import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { OtpService } from '../auth/otp.service';
import { PasswordService } from '../auth/password.service';
import { TokenService } from '../auth/token.service';
import { AppError } from '../common/errors';
import { isStrongPassword, isValidIranMobile, isValidIranianNationalId, normalizeDigits } from '../common/input-rules';
import { ACCOUNT_EVENTS, type AccountEvents } from '../documents/account-events';
import { DocumentsService } from '../documents/documents.service';
import { GeoService } from '../geo/geo.service';
import type { AccountStatus, Role } from '../users/account-status';
import { ClubManagerProfile } from '../users/profiles/club-manager-profile.schema';
import { OrganizationProfile } from '../users/profiles/organization-profile.schema';
import { RefereeProfile } from '../users/profiles/referee-profile.schema';
import { StudentProfile } from '../users/profiles/student-profile.schema';
import { TrainerProfile } from '../users/profiles/trainer-profile.schema';
import { UsersService } from '../users/users.service';
import type { StartRegistrationRequest } from './dto/registration.dto';
import { parseBirthDate, tehranToday, validateRoleFields, type RegistrationRole } from './registration.rules';

export const REGISTRATION_TOKEN_TTL_SECONDS = 3600;
/** An unverified account older than this no longer blocks its national ID / mobile and is purged. */
export const STALE_UNVERIFIED_MS = 24 * 3600 * 1000;
export const START_IP_LIMIT = 20;
export const START_IP_WINDOW_SECONDS = 3600;
const PURGE_BATCH = 200;

const nameOk = (v: string) => v.trim().length >= 2 && v.trim().length <= 50;

export interface RegistrationCtx {
  ip?: string;
}

@Injectable()
export class RegistrationService {
  private readonly logger = new Logger(RegistrationService.name);

  constructor(
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
    private readonly geo: GeoService,
    private readonly documents: DocumentsService,
    @Inject(ACCOUNT_EVENTS) private readonly events: AccountEvents,
    private readonly audit: AuditService,
    @InjectModel(StudentProfile.name) private readonly studentProfiles: Model<StudentProfile>,
    @InjectModel(TrainerProfile.name) private readonly trainerProfiles: Model<TrainerProfile>,
    @InjectModel(ClubManagerProfile.name) private readonly clubProfiles: Model<ClubManagerProfile>,
    @InjectModel(OrganizationProfile.name) private readonly orgProfiles: Model<OrganizationProfile>,
    @InjectModel(RefereeProfile.name) private readonly refereeProfiles: Model<RefereeProfile>,
  ) {}

  private profileModel(role: RegistrationRole): Model<any> {
    return {
      student: this.studentProfiles,
      trainer: this.trainerProfiles,
      club_manager: this.clubProfiles,
      organization: this.orgProfiles,
      referee: this.refereeProfiles,
    }[role] as Model<any>;
  }

  async start(dto: StartRegistrationRequest, ctx: RegistrationCtx): Promise<{ registrationToken: string; expiresInSeconds: number }> {
    const nationalId = normalizeDigits(dto.nationalId);
    const mobile = normalizeDigits(dto.mobile);
    const today = tehranToday();
    const fields: string[] = [];

    if (!nameOk(dto.firstName)) fields.push('firstName');
    if (!nameOk(dto.lastName)) fields.push('lastName');
    if (!isValidIranianNationalId(dto.nationalId)) fields.push('nationalId');
    const birthDate = parseBirthDate(dto.birthDate, today);
    if (!birthDate) fields.push('birthDate');
    if (!isValidIranMobile(dto.mobile)) fields.push('mobile');
    if (!isStrongPassword(dto.password)) fields.push('password');
    if (dto.passwordConfirm !== dto.password) fields.push('passwordConfirm');
    const role = dto.role;
    const rf = validateRoleFields(role, dto.roleFields ?? {}, today);
    fields.push(...rf.fields);
    fields.push(...(await this.geo.invalidSelection(dto.provinceId, dto.cityId, dto.sportId)));
    if (fields.length > 0) throw new AppError('VALIDATION_FAILED', 400, { fields });

    const passwordHash = await this.passwords.hash(dto.password);
    const input = {
      nationalId, mobile, passwordHash, role,
      firstName: dto.firstName.trim(), lastName: dto.lastName.trim(), birthDate: birthDate!, gender: dto.gender,
      provinceId: dto.provinceId, cityId: dto.cityId, sportId: dto.sportId, termsAcceptedAt: new Date(),
    };

    let user;
    try {
      user = await this.users.create(input);
    } catch (err) {
      if (!(err instanceof AppError) || (err.code !== 'NATIONAL_ID_TAKEN' && err.code !== 'MOBILE_TAKEN')) throw err;
      // An abandoned (unverified, > 24 h) registration must not lock the person out of their own identity.
      const cutoff = new Date(Date.now() - STALE_UNVERIFIED_MS);
      const stale = await this.users.findStaleUnverifiedByIdentity(nationalId, mobile, cutoff);
      let purged = 0;
      for (const id of stale) if (await this.purgeUser(id, cutoff)) purged += 1;
      if (purged === 0) throw this.taken(err);
      try {
        user = await this.users.create(input);
      } catch (again) {
        throw again instanceof AppError && (again.code === 'NATIONAL_ID_TAKEN' || again.code === 'MOBILE_TAKEN') ? this.taken(again) : again;
      }
    }

    try {
      await this.profileModel(role).create({ userId: user.id, ...rf.clean });
    } catch (err) {
      await this.users.deleteUnverified(user.id).catch(() => undefined);
      throw err;
    }

    await this.audit.record({
      actorId: user.id, actorRole: role, action: 'registration.start', targetType: 'user', targetId: user.id,
      meta: { role }, ...(ctx.ip ? { ip: ctx.ip } : {}),
    });

    // A failing SMS provider must not strand the account behind a 409: the token is issued and resend-otp retries.
    try {
      await this.otp.request(mobile, 'registration', { ip: ctx.ip, deliver: true });
    } catch (err) {
      this.logger.warn(`registration otp not sent: ${err instanceof AppError ? err.code : err instanceof Error ? err.constructor.name : 'error'}`);
    }
    return { registrationToken: this.tokens.issueRegistration(user.id, REGISTRATION_TOKEN_TTL_SECONDS), expiresInSeconds: REGISTRATION_TOKEN_TTL_SECONDS };
  }

  /** The conflict names the field it belongs to; never the value. */
  private taken(err: AppError): AppError {
    return new AppError(err.code, 409, { fields: [err.code === 'NATIONAL_ID_TAKEN' ? 'nationalId' : 'mobile'] });
  }

  private async subject(userId: string) {
    const s = await this.users.getRegistrationSubject(userId);
    if (!s || s.status !== 'unverified') throw new AppError('UNAUTHORIZED', 401);
    return s;
  }

  async resendOtp(userId: string, ctx: RegistrationCtx): Promise<{ expiresInSeconds: number; resendAfterSeconds: number }> {
    const s = await this.subject(userId);
    if (s.mobileVerified) throw new AppError('CONFLICT', 409);
    return this.otp.request(s.mobile, 'registration', { ip: ctx.ip, deliver: true }).catch((err: unknown) => {
      if (err instanceof AppError) throw err;
      this.logger.error(`registration otp delivery failed: ${err instanceof Error ? err.constructor.name : 'error'}`);
      throw new AppError('SERVICE_UNAVAILABLE', 503);
    });
  }

  async verifyOtp(userId: string, code: string, ctx: RegistrationCtx): Promise<{ verified: true }> {
    const s = await this.subject(userId);
    if (s.mobileVerified) return { verified: true };
    // 400, not 401: the web client treats 401 on these routes as an expired registration session.
    if (!(await this.otp.verify(s.mobile, 'registration', code, { ip: ctx.ip }))) throw new AppError('AUTH_INVALID_OTP', 400);
    await this.users.markMobileVerified(userId);
    await this.audit.record({
      actorId: userId, actorRole: s.role, action: 'registration.verify_otp', targetType: 'user', targetId: userId, ...(ctx.ip ? { ip: ctx.ip } : {}),
    });
    return { verified: true };
  }

  async submit(userId: string, ctx: RegistrationCtx): Promise<{ status: 'pending_review' | 'approved' }> {
    const s = await this.subject(userId);
    if (!s.mobileVerified) throw new AppError('MOBILE_NOT_VERIFIED', 409);
    await this.assertDocuments(userId, s.role);
    await this.users.setStatus(userId, 'pending_review', { id: userId, role: s.role });
    await this.audit.record({
      actorId: userId, actorRole: s.role, action: 'registration.submit', targetType: 'user', targetId: userId, ...(ctx.ip ? { ip: ctx.ip } : {}),
    });
    try {
      await this.events.registrationSubmitted(userId); // SMS-01
    } catch {
      this.logger.error('registration-submitted event failed');
    }
    return { status: await this.evaluate(userId) };
  }

  async resubmit(userId: string, ctx: RegistrationCtx): Promise<{ status: 'pending_review' | 'approved' }> {
    const state = await this.users.getAuthState(userId);
    if (!state) throw new AppError('UNAUTHORIZED', 401);
    if (state.status !== 'rejected') throw new AppError('INVALID_STATUS_TRANSITION', 409);
    await this.assertDocuments(userId, state.role);
    // setStatus clears statusReason (history keeps it) and is conditional on `rejected`: concurrent calls move it once.
    await this.users.setStatus(userId, 'pending_review', { id: userId, role: state.role });
    await this.audit.record({
      actorId: userId, actorRole: state.role, action: 'registration.resubmit', targetType: 'user', targetId: userId, ...(ctx.ip ? { ip: ctx.ip } : {}),
    });
    return { status: await this.evaluate(userId) };
  }

  private async assertDocuments(userId: string, role: Role): Promise<void> {
    const missing = await this.documents.missingRequired(userId, role);
    if (missing.length > 0) throw new AppError('DOCUMENTS_MISSING', 409, { missing });
  }

  /** Auto-approval (students; or everything already approved), then the resulting status. */
  private async evaluate(userId: string): Promise<'pending_review' | 'approved'> {
    try {
      await this.documents.evaluateAccount(userId);
    } catch {
      this.logger.warn('account evaluation after submit failed; it is retried on the next document event');
    }
    const st = (await this.users.getAuthState(userId))?.status as AccountStatus | undefined;
    return st === 'approved' ? 'approved' : 'pending_review';
  }

  // ------------------------------------------------------------------ cleanup of abandoned registrations

  /** Deletes one still-unverified account older than `cutoff` with its profile and documents. False when it no longer qualifies. */
  async purgeUser(userId: string, cutoff: Date): Promise<boolean> {
    if (!(await this.users.deleteUnverified(userId, cutoff))) return false;
    await Promise.all(
      (['student', 'trainer', 'club_manager', 'organization', 'referee'] as RegistrationRole[]).map((r) => this.profileModel(r).deleteMany({ userId })),
    );
    await this.documents.purgeUserDocuments(userId);
    return true;
  }

  /** The cleanup job: unverified accounts older than 24 h. */
  async purgeStaleUnverified(now: Date = new Date()): Promise<{ purged: number }> {
    const cutoff = new Date(now.getTime() - STALE_UNVERIFIED_MS);
    let purged = 0;
    for (const id of await this.users.findStaleUnverifiedIds(cutoff, PURGE_BATCH)) {
      try {
        if (await this.purgeUser(id, cutoff)) purged += 1;
      } catch {
        this.logger.warn('stale registration purge: one account skipped');
      }
    }
    return { purged };
  }
}
