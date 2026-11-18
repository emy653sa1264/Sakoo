import { z } from 'zod';
import { normalizePersianText, toAsciiDigits } from './normalize';
import {
  DEFAULT_AGE_GROUPS,
  SkillLevels,
  WeightModels,
  validateWeightClasses,
  type AgeGroup,
  type Gender as GenderT,
  type SkillLevel,
  type WeightClass,
  type WeightModel,
} from './competition-engine';
import { CompetitionFormats, DEFAULT_SCORING, DEFAULT_TIE_BREAKERS, TieBreakers, type BracketFormat, type CompetitionFormat, type ScoringRules, type StandingRow, type TieBreaker } from './competition-bracket';

/**
 * draft -> pending_approval -> registration_open (published by the admin) -> registration_closed -> brackets_generated
 * -> in_progress -> finished. `rejected` goes back to editing; `cancelled` is terminal (everyone is refunded).
 */
export const CompetitionStatus = {
  Draft: 'draft',
  PendingApproval: 'pending_approval',
  Rejected: 'rejected',
  RegistrationOpen: 'registration_open',
  RegistrationClosed: 'registration_closed',
  BracketsGenerated: 'brackets_generated',
  InProgress: 'in_progress',
  Finished: 'finished',
  Cancelled: 'cancelled',
} as const;
export type CompetitionStatus = (typeof CompetitionStatus)[keyof typeof CompetitionStatus];
export const CompetitionStatusLabels: Record<CompetitionStatus, string> = {
  draft: 'پیش‌نویس',
  pending_approval: 'در انتظار تأیید',
  rejected: 'ردشده',
  registration_open: 'ثبت‌نام باز',
  registration_closed: 'ثبت‌نام بسته',
  brackets_generated: 'جدول تولید شد',
  in_progress: 'در حال برگزاری',
  finished: 'پایان‌یافته',
  cancelled: 'لغوشده',
};
/** Statuses the public can see. */
export const PUBLIC_COMPETITION_STATUSES: CompetitionStatus[] = ['registration_open', 'registration_closed', 'brackets_generated', 'in_progress', 'finished'];

export type CompetitionRegistrationStatus = 'pending_payment' | 'registered' | 'cancelled' | 'expired';
export type CompetitionRegistrationPaymentStatus = 'unpaid' | 'paid' | 'refunded';
export type MatchStatus = 'pending' | 'ready' | 'submitted' | 'confirmed' | 'bye';
export type MatchWinner = 'one' | 'two' | 'draw';
export type CompetitionEarningStatus = 'pending' | 'settled' | 'void';
/** The ledger kind of competition revenue (Phase 5 ledger model, separate collection). */
export const COMPETITION_FEE_KIND = 'competition_fee';

const text = (min: number, max: number, msg?: string) => z.string().transform(normalizePersianText).pipe(z.string().min(min, msg).max(max, msg));
const isoDay = z
  .string()
  .transform(toAsciiDigits)
  .pipe(
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'تاریخ را به شکل YYYY-MM-DD وارد کنید.')
      .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s, 'تاریخ معتبر نیست.'),
  );
const instant = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'زمان معتبر نیست.');
const key = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/, 'کلید باید لاتین (حروف کوچک، عدد و خط تیره) باشد.');
const kg = z.number().min(0, 'وزن نمی‌تواند منفی باشد.').max(300, 'وزن معتبر نیست.').multipleOf(0.01, 'وزن حداکثر دو رقم اعشار دارد.');

export const AgeGroupInput = z
  .object({
    key,
    name: text(2, 40),
    minAge: z.number().int().min(3).max(100),
    maxAge: z.number().int().min(3).max(120).optional(),
  })
  .strict()
  .refine((g) => g.maxAge === undefined || g.maxAge >= g.minAge, { message: 'حداکثر سن از حداقل کمتر است.', path: ['maxAge'] });

export const WeightClassInput = z
  .object({
    key,
    name: text(2, 40),
    gender: z.enum(['male', 'female', 'any']),
    ageGroup: z.string().min(1).max(40),
    minWeight: kg.optional(),
    maxWeight: kg.optional(),
  })
  .strict();

export const ScoringInput = z
  .object({ win: z.number().int().min(0).max(100), draw: z.number().int().min(0).max(100), loss: z.number().int().min(0).max(100) })
  .strict();

const RULE_DEFAULTS = {
  weighInRequired: true,
  autoCategorize: true,
  weightModel: 'fixed',
  format: 'auto',
  roundRobinMax: 5,
  splitBySkill: false,
  scoring: { ...DEFAULT_SCORING },
  tieBreakers: [...DEFAULT_TIE_BREAKERS],
  allowDraw: false,
  autoPublishResults: true,
  autoGenerateBrackets: false,
};
const rulesShape = z
  .object({
    /** Weigh-in must be confirmed before brackets can be generated. */
    weighInRequired: z.boolean(),
    /** Off: paid registrations stay unassigned until the organizer runs the categorization. */
    autoCategorize: z.boolean(),
    weightModel: z.enum(WeightModels),
    format: z.enum(CompetitionFormats),
    /** Format auto: up to this many athletes play a round robin. */
    roundRobinMax: z.number().int().min(2).max(8),
    splitBySkill: z.boolean(),
    scoring: ScoringInput,
    tieBreakers: z.array(z.enum(TieBreakers)).min(1).max(5),
    allowDraw: z.boolean(),
    autoPublishResults: z.boolean(),
    /** The expiry job generates the brackets once registration has closed. */
    autoGenerateBrackets: z.boolean(),
    season: z.string().trim().max(20).optional(),
    rulesVersion: z.string().trim().max(40).optional(),
  })
  .strict();
/** Missing rules (or missing keys) take the defaults. */
export const CompetitionRulesInput = z.preprocess((v) => (v === undefined ? { ...RULE_DEFAULTS } : v && typeof v === 'object' && !Array.isArray(v) ? { ...RULE_DEFAULTS, ...v } : v), rulesShape);
export const CompetitionRulesPatch = rulesShape.partial().strict();
export type CompetitionRules = z.infer<typeof rulesShape>;

const core = {
  title: text(3, 120, 'عنوان باید بین ۳ تا ۱۲۰ نویسه باشد.'),
  sportId: z.string().trim().min(2).max(40),
  posterFileId: z.string().trim().min(1).max(64).optional(),
  provinceId: z.string().trim().min(2).max(40),
  cityId: z.string().trim().min(2).max(60),
  venue: text(2, 120, 'نام سالن را وارد کنید.'),
  address: text(0, 300).optional(),
  /** Gregorian YYYY-MM-DD (Asia/Tehran). */
  eventDate: isoDay,
  eventEndDate: isoDay.optional(),
  registrationDeadline: instant,
  capacity: z.number().int('ظرفیت باید عدد صحیح باشد.').min(2, 'ظرفیت حداقل ۲ نفر است.').max(5000, 'ظرفیت حداکثر ۵۰۰۰ نفر است.'),
  /** Registration fee in Toman; 0 = free. */
  fee: z.number().int('هزینه باید عدد صحیح (تومان) باشد.').min(0).max(100_000_000),
};
const lists = {
  description: text(0, 4000),
  genders: z.array(z.enum(['male', 'female'])).min(1, 'حداقل یک جنسیت لازم است.').max(2),
  ageGroups: z.array(AgeGroupInput).min(1).max(12),
  weightClasses: z.array(WeightClassInput).max(120),
};

type Candidate = {
  eventDate?: string;
  eventEndDate?: string;
  registrationDeadline?: string;
  ageGroups?: AgeGroup[];
  weightClasses?: WeightClass[];
  rules?: { weightModel: WeightModel };
};

/** Cross-field checks shared by create and by a patch merged onto the stored competition. */
export function checkCompetition(c: Candidate): string[] {
  const errors: string[] = [];
  if (c.eventDate && c.eventEndDate && c.eventEndDate < c.eventDate) errors.push('تاریخ پایان قبل از شروع است.');
  if (c.eventDate && c.registrationDeadline && Date.parse(c.registrationDeadline) >= Date.parse(`${c.eventDate}T00:00:00+03:30`)) errors.push('مهلت ثبت‌نام باید پیش از روز مسابقه باشد.');
  if (c.ageGroups) {
    const gs = c.ageGroups;
    if (new Set(gs.map((g) => g.key)).size !== gs.length) errors.push('کلید گروه‌های سنی تکراری است.');
    for (let i = 0; i < gs.length; i++) {
      for (let j = i + 1; j < gs.length; j++) {
        const a = gs[i];
        const b = gs[j];
        if (a.minAge <= (b.maxAge ?? Infinity) && b.minAge <= (a.maxAge ?? Infinity)) errors.push(`گروه‌های سنی «${a.name}» و «${b.name}» همپوشانی دارند.`);
      }
    }
  }
  if (c.weightClasses && c.rules) errors.push(...validateWeightClasses(c.weightClasses as WeightClass[], c.rules.weightModel, c.ageGroups?.map((g) => g.key)));
  return errors;
}

export const CompetitionBase = z
  .object({
    ...core,
    description: lists.description.default(''),
    genders: lists.genders.default(['male', 'female']),
    ageGroups: lists.ageGroups.default(DEFAULT_AGE_GROUPS),
    weightClasses: lists.weightClasses.default([]),
    rules: CompetitionRulesInput,
  })
  .strict();
export const CompetitionInput = CompetitionBase.superRefine((c, ctx) => {
  for (const message of checkCompetition(c)) ctx.addIssue({ code: 'custom', message });
});
export type CompetitionInput = z.infer<typeof CompetitionInput>;
/** Partial update; the API merges it onto the stored competition and re-runs `CompetitionInput`. */
export const CompetitionPatch = z.object({ ...core, ...lists, rules: CompetitionRulesPatch }).partial().strict();
export type CompetitionPatch = z.infer<typeof CompetitionPatch>;

export const CompetitionRejectInput = z.object({ reason: text(3, 200, 'دلیل رد باید بین ۳ تا ۲۰۰ نویسه باشد.') }).strict();
export const CompetitionCancelInput = z.object({ reason: text(3, 200, 'دلیل لغو باید بین ۳ تا ۲۰۰ نویسه باشد.') }).strict();

export const CompetitionListQuery = z.object({
  q: z.string().trim().max(80).optional(),
  sportId: z.string().trim().max(40).optional(),
  cityId: z.string().trim().max(60).optional(),
  status: z.enum(Object.values(CompetitionStatus) as [CompetitionStatus, ...CompetitionStatus[]]).optional(),
  open: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type CompetitionListQuery = z.infer<typeof CompetitionListQuery>;

export const RegisterInput = z
  .object({
    /** A parent registers a linked child by naming the child's user id. */
    athleteId: z.string().trim().min(1).max(64).optional(),
    birthDate: isoDay,
    gender: z.enum(['male', 'female'], { message: 'جنسیت را انتخاب کنید.' }),
    /** Declared weight in kg; the official weigh-in decides. */
    declaredWeight: kg.refine((w) => w > 0, 'وزن را وارد کنید.'),
    skillLevel: z.enum(SkillLevels).optional(),
    clubName: text(0, 80).optional(),
    payWith: z.enum(['wallet', 'gateway'], { message: 'روش پرداخت معتبر نیست.' }),
  })
  .strict();
export type RegisterInput = z.infer<typeof RegisterInput>;
export const RegistrationPayInput = z.object({ payWith: z.enum(['wallet', 'gateway'], { message: 'روش پرداخت معتبر نیست.' }) }).strict();

export const WeighInInput = z.object({ actualWeight: kg.refine((w) => w > 0, 'وزن را وارد کنید.') }).strict();
export const AthleteCorrectionInput = z
  .object({
    birthDate: isoDay.optional(),
    gender: z.enum(['male', 'female']).optional(),
    clubName: text(0, 80).optional(),
    skillLevel: z.enum(SkillLevels).optional(),
    reason: text(3, 200, 'دلیل اصلاح الزامی است.'),
  })
  .strict();
export const MergeCategoryInput = z.object({ intoCategoryId: z.string().min(1).max(64) }).strict();
export const RefereeAssignInput = z.object({ mobile: z.string().transform(toAsciiDigits).pipe(z.string().regex(/^09\d{9}$/, 'شمارهٔ موبایل معتبر نیست.')) }).strict();
export const MatchScheduleInput = z
  .object({ court: text(1, 40).optional(), scheduledAt: instant.optional(), refereeId: z.string().min(1).max(64).optional() })
  .strict();

const score = z.number().int('امتیاز باید عدد صحیح باشد.').min(0).max(10_000);
export const MatchResultInput = z
  .object({
    scoreOne: score,
    scoreTwo: score,
    technicalOne: score.optional(),
    technicalTwo: score.optional(),
    winner: z.enum(['one', 'two', 'draw'], { message: 'برنده را مشخص کنید.' }),
  })
  .strict();
export type MatchResultInput = z.infer<typeof MatchResultInput>;
export const MatchCorrectionInput = MatchResultInput.extend({ reason: text(3, 200, 'دلیل اصلاح الزامی است.') });

// ── DTOs ───────────────────────────────────────────────────────────────────

export interface CompetitionCardDto {
  id: string;
  title: string;
  sportId: string;
  provinceId: string;
  cityId: string;
  venue: string;
  eventDate: string;
  eventEndDate: string;
  registrationDeadline: string;
  capacity: number;
  registeredCount: number;
  fee: number;
  status: CompetitionStatus;
  /** Status is open and the deadline has not passed and seats remain. */
  registrationOpen: boolean;
  format: CompetitionFormat;
  weightModel: WeightModel;
  posterUrl?: string;
}

export interface CompetitionDto extends CompetitionCardDto {
  organizerName: string;
  clubName?: string;
  description: string;
  address?: string;
  genders: GenderT[];
  ageGroups: AgeGroup[];
  weightClasses: WeightClass[];
  rules: CompetitionRules;
  resultsPublished: boolean;
  createdAt: string;
  publishedAt?: string;
  /** Owner / admin views only. */
  ownerId?: string;
  rejectionReason?: string;
  posterFileId?: string;
  refereeCount?: number;
}

export interface RefereeDto {
  userId: string;
  name: string;
  mobile?: string;
}

export interface RegistrationDto {
  id: string;
  competitionId: string;
  competitionTitle: string;
  eventDate: string;
  athleteId: string;
  athleteName: string;
  payerId: string;
  clubName?: string;
  birthDate: string;
  gender: GenderT;
  skillLevel?: SkillLevel;
  declaredWeight: number;
  weighedWeight?: number;
  status: CompetitionRegistrationStatus;
  paymentStatus: CompetitionRegistrationPaymentStatus;
  fee: number;
  holdExpiresAt?: string;
  /** `ineligible` after a weigh-in that fits no class; such athletes are left out of the brackets. */
  eligibility: 'eligible' | 'ineligible';
  category?: { id: string; key: string; label: string };
  bibNumber?: number;
  cardCode?: string;
  refundAmount?: number;
  createdAt: string;
  paidAt?: string;
}

export interface RegisterResultDto {
  registration: RegistrationDto;
  /** Present when the payer must go to the gateway. */
  redirectUrl?: string;
}

export interface CategoryDto {
  id: string;
  key: string;
  label: string;
  ageGroup: string;
  gender: GenderT;
  weightClass: string | null;
  skillLevel: SkillLevel | null;
  athleteCount: number;
  mergedIntoId?: string;
  bracket?: { id: string; format: BracketFormat; generationVersion: number; stale: boolean };
}

export interface ParticipantDto {
  registrationId: string;
  athleteName: string;
  clubName?: string;
  bibNumber?: number;
}

export interface MatchDto {
  id: string;
  bracketId: string;
  categoryId: string;
  round: number;
  number: number;
  one?: ParticipantDto;
  two?: ParticipantDto;
  bye: boolean;
  status: MatchStatus;
  winner?: MatchWinner;
  scoreOne?: number;
  scoreTwo?: number;
  technicalOne?: number;
  technicalTwo?: number;
  refereeId?: string;
  court?: string;
  scheduledAt?: string;
  submittedAt?: string;
  confirmedAt?: string;
  /** Number of corrections applied after confirmation. */
  corrections: number;
}

export interface StandingDto extends Omit<StandingRow, 'id'> {
  participant: ParticipantDto;
}

export interface BracketDto {
  id: string;
  competitionId: string;
  categoryId: string;
  categoryLabel: string;
  format: BracketFormat;
  size: number;
  rounds: number;
  byes: number;
  generationVersion: number;
  status: 'active' | 'superseded';
  /** A weigh-in or data correction changed the group after generation: regenerate before the start. */
  stale: boolean;
  complete: boolean;
  generatedAt: string;
  matches: MatchDto[];
  standings?: StandingDto[];
}

export interface BracketSummaryDto {
  categoryId: string;
  categoryLabel: string;
  athletes: number;
  /** What `generate` would do. `none` = fewer than two athletes (merge needed). */
  proposedFormat: BracketFormat | 'none';
  byes: number;
  matches: number;
  status: 'ready' | 'needs_merge' | 'locked' | 'has_unweighed';
}

export interface GenerateReportDto {
  generated: { categoryId: string; bracketId: string; version: number }[];
  /** Kept as is because matches already have results. */
  locked: string[];
  /** Fewer than two athletes: no bracket. */
  skipped: string[];
}

export interface FinalStandingDto {
  categoryId: string;
  categoryLabel: string;
  complete: boolean;
  places: { rank: number; participant: ParticipantDto }[];
}

export interface AthleteCardDto {
  code: string;
  /** Encode this string in the QR. */
  qrPayload: string;
  status: 'active' | 'revoked';
  competitionId: string;
  competitionTitle: string;
  eventDate: string;
  venue: string;
  athleteName: string;
  clubName?: string;
  categoryLabel?: string;
  bibNumber: number;
  result?: { rank: number; label: string };
  issuedAt: string;
}

/** Public verify: only the name, the competition and the result. */
export interface CardVerifyDto {
  valid: boolean;
  name?: string;
  competition?: string;
  result?: { rank: number; label: string };
}

export interface CompetitionFinanceDto {
  gross: number;
  commission: number;
  ownerAmount: number;
  pending: number;
  settled: number;
  registrations: number;
  refunded: number;
}

export const rankLabel = (rank: number): string => (rank === 1 ? 'قهرمان' : rank === 2 ? 'نایب‌قهرمان' : rank === 3 ? 'مقام سوم' : `رتبهٔ ${rank}`);

/** Notification types of this module. Not part of the `NotificationType` union yet (the web icon map is exhaustive); the web falls back to the default icon. */
export const CompetitionNotificationType = { Status: 'competition_status', Registered: 'competition_registered', Result: 'competition_result' } as const;
