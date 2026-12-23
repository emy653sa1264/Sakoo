import { Body, Controller, Get, Global, Injectable, Module, Patch } from '@nestjs/common';
import { InjectConnection, InjectModel, MongooseModule, Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { Connection, Model } from 'mongoose';
import { z } from 'zod';
import { ApplicantRoles, type ApplicantRole, CoachShareKinds, type CoachShareKind, type CoachShareRule, WALLET_LIMITS, toAsciiDigits, DEFAULT_SPACES_SETTINGS, SpacesSettingsPatch, type SpacesSettings, DEFAULT_REVENUE_SETTINGS, RevenueSettingsPatch, type RevenueSettings, DEFAULT_GAME_POINTS, GamePointsPatch, type GamePoints } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { parse } from '../common/zod.js';
import { assertPercentRoom } from '../coach-share/revenue-share.rules.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { TUITION_DUE_DAY } from '../tuition/tuition.schema.js';
import { IntegrityService } from './integrity.service.js';

/** Platform-wide values the super admin can change (one document, key `platform`). */
@Schema({ collection: 'settings', timestamps: true, minimize: false })
export class Setting {
  @Prop({ required: true, unique: true }) key: string;
  @Prop({ type: Object, default: {} }) value: Record<string, unknown>;
  updatedAt: Date;
}
export const SettingSchema = SchemaFactory.createForClass(Setting);

const APPLICANT_ROLES = [...ApplicantRoles];

export interface PlatformSettings {
  /** Stored only (no fee is charged yet). */
  platformFeePercent: number;
  /** Enforced on new withdrawal requests; never below the hard floor in WALLET_LIMITS. */
  withdrawalMin: number;
  /** Day of the Jalali month tuition is due; drives overdue status (finance, dashboard, /tuition). */
  tuitionDueDay: number;
  /** Enforced on `POST /registrations` per applicant role. */
  registrationOpen: Record<ApplicantRole, boolean>;
  /** Stored only; ASCII digits. */
  supportPhone: string;
  /** Whole percent SEKO keeps of each settled seller part (the seller is credited the rest, rounded down). */
  sellerCommissionPercent: number;
  /** Coach revenue share per purchase kind (credited to the buyer's coaches; split equally between several). */
  coachShare: Record<CoachShareKind, CoachShareRule>;
  /** Training-space marketplace rules. */
  spaces: SpacesSettings;
  /** Revenue split rules (see packages/shared/src/revenue.ts). */
  revenue: RevenueSettings;
  /** Points per healthy activity (the gamification engine). */
  gamePoints: GamePoints;
  /** Feature flags. */
  features: { competitions: boolean };
}

export const DEFAULT_SETTINGS: PlatformSettings = {
  platformFeePercent: 0,
  withdrawalMin: WALLET_LIMITS.minWithdrawal,
  tuitionDueDay: TUITION_DUE_DAY,
  registrationOpen: Object.fromEntries(APPLICANT_ROLES.map((r) => [r, true])) as Record<ApplicantRole, boolean>,
  supportPhone: '',
  sellerCommissionPercent: 10,
  // The coach's 10% of store link purchases and of club fees.
  coachShare: Object.fromEntries(CoachShareKinds.map((k) => [k, { enabled: true, mode: 'percent', value: 10 }])) as Record<CoachShareKind, CoachShareRule>,
  spaces: { ...DEFAULT_SPACES_SETTINGS },
  features: { competitions: false },
  revenue: { ...DEFAULT_REVENUE_SETTINGS },
  gamePoints: { ...DEFAULT_GAME_POINTS },
};

const digits = (v: unknown) => (typeof v === 'string' ? toAsciiDigits(v).replace(/[\s-]/g, '') : v);

export const SettingsPatch = z
  .object({
    platformFeePercent: z.number().min(0, 'کارمزد نمی‌تواند منفی باشد.').max(50, 'کارمزد حداکثر ۵۰٪ است.'),
    withdrawalMin: z
      .number()
      .int('حداقل برداشت باید عدد صحیح باشد.')
      .min(WALLET_LIMITS.minWithdrawal, 'حداقل برداشت نمی‌تواند کمتر از ۵۰٬۰۰۰ تومان باشد.')
      .max(WALLET_LIMITS.maxTopup, 'حداقل برداشت بیش از حد بزرگ است.'),
    tuitionDueDay: z.number().int('روز سررسید باید عدد صحیح باشد.').min(1, 'روز سررسید بین ۱ تا ۲۹ است.').max(29, 'روز سررسید بین ۱ تا ۲۹ است.'),
    registrationOpen: z.object(Object.fromEntries(APPLICANT_ROLES.map((r) => [r, z.boolean()]))).partial().strict(),
    supportPhone: z.preprocess(digits, z.string().regex(/^(\d{8,13})?$/, 'شمارهٔ پشتیبانی معتبر نیست.')),
    sellerCommissionPercent: z
      .number()
      .int('کارمزد فروشندگان باید عدد صحیح باشد.')
      .min(0, 'کارمزد نمی‌تواند منفی باشد.')
      .max(50, 'کارمزد حداکثر ۵۰٪ است.'),
    coachShare: z
      .object(
        Object.fromEntries(
          CoachShareKinds.map((k) => [
            k,
            z
              .object({
                enabled: z.boolean(),
                mode: z.enum(['percent', 'fixed']),
                value: z.number().int('مقدار سهم باید عدد صحیح باشد.').min(1, 'مقدار سهم باید بیشتر از صفر باشد.').max(100_000_000, 'مقدار سهم بیش از حد بزرگ است.'),
              })
              .strict()
              .superRefine((r, ctx) => {
                if (r.mode === 'percent' && r.value > 100) ctx.addIssue({ code: 'custom', path: ['value'], message: 'سهم درصدی حداکثر ۱۰۰٪ است.' });
              }),
          ]),
        ),
      )
      .partial()
      .strict(),
    spaces: SpacesSettingsPatch,
    revenue: RevenueSettingsPatch,
    gamePoints: GamePointsPatch,
    features: z.object({ competitions: z.boolean() }).partial().strict(),
  })
  .partial()
  .strict();

@Injectable()
export class SettingsService {
  constructor(
    @InjectModel(Setting.name) private readonly settings: Model<Setting>,
    @InjectConnection() private readonly connection: Connection,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<PlatformSettings & { updatedAt?: Date }> {
    const doc = await this.settings.findOne({ key: 'platform' }).lean();
    const v = (doc?.value ?? {}) as Partial<PlatformSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...v,
      registrationOpen: { ...DEFAULT_SETTINGS.registrationOpen, ...(v.registrationOpen ?? {}) },
      coachShare: { ...DEFAULT_SETTINGS.coachShare, ...(v.coachShare ?? {}) },
      spaces: { ...DEFAULT_SETTINGS.spaces, ...(v.spaces ?? {}) },
      features: { ...DEFAULT_SETTINGS.features, ...(v.features ?? {}) },
      revenue: { ...DEFAULT_SETTINGS.revenue, ...(v.revenue ?? {}) },
      gamePoints: { ...DEFAULT_SETTINGS.gamePoints, ...(v.gamePoints ?? {}) },
      ...(doc ? { updatedAt: doc.updatedAt } : {}),
    };
  }

  async update(patch: z.infer<typeof SettingsPatch>, actor?: { id: string; role: string }) {
    const before = await this.get();
    if (patch.coachShare || patch.revenue?.clubJudgesPercent !== undefined) {
      // The coach's, the judges' and every active beneficiary's percent must fit within 100% of the purchase.
      const merged = { ...before.coachShare, ...patch.coachShare };
      const bens = await this.connection.collection('revenue_beneficiaries').find({}).toArray();
      assertPercentRoom(merged, bens as unknown as { active: boolean; rules?: Record<string, CoachShareRule> }[], patch.revenue?.clubJudgesPercent ?? before.revenue.clubJudgesPercent);
    }
    const $set: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'registrationOpen') {
        for (const [role, open] of Object.entries(v as Record<string, boolean>)) $set[`value.registrationOpen.${role}`] = open;
      } else if (k === 'coachShare') {
        for (const [kind, rule] of Object.entries(v as Record<string, unknown>)) $set[`value.coachShare.${kind}`] = rule;
      } else if (k === 'spaces' || k === 'features' || k === 'revenue' || k === 'gamePoints') {
        for (const [key, val] of Object.entries(v as Record<string, unknown>)) $set[`value.${k}.${key}`] = val;
      } else $set[`value.${k}`] = v;
    }
    if (Object.keys($set).length) await this.settings.updateOne({ key: 'platform' }, { $set }, { upsert: true });
    const after = await this.get();
    const pick = (o: unknown, key: string) => key.split('.').reduce<unknown>((x, p) => (x as Record<string, unknown> | undefined)?.[p], o);
    const changes: Record<string, { before: unknown; after: unknown }> = {};
    for (const path of Object.keys($set)) {
      const key = path.slice('value.'.length);
      const b = pick(before, key);
      const a = pick(after, key);
      if (JSON.stringify(b) !== JSON.stringify(a)) changes[key] = { before: b, after: a };
    }
    if (Object.keys(changes).length) {
      await this.audit.record({ actorId: actor?.id ?? null, actorRole: actor?.role ?? 'system', action: 'settings.update', entity: 'settings', entityId: 'platform', changes });
    }
    return after;
  }
}

@Controller('admin/settings')
@Roles('super_admin')
export class AdminSettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  get() {
    return this.settings.get();
  }

  @Patch()
  update(@Body() body: unknown, @CurrentUser() admin: UserDocument) {
    return this.settings.update(parse(SettingsPatch, body ?? {}), { id: String(admin.id), role: 'super_admin' });
  }
}

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: Setting.name, schema: SettingSchema }])],
  providers: [SettingsService, IntegrityService],
  controllers: [AdminSettingsController],
  exports: [SettingsService, IntegrityService],
})
export class SettingsModule {}
