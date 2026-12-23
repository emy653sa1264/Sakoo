import { z } from 'zod';
import { normalizeMobile, toAsciiDigits } from './normalize';

/** Compact upper-case Sheba: `IR` + 24 digits. */
export function normalizeSheba(input: string): string {
  return toAsciiDigits(input).replace(/[\s-]/g, '').toUpperCase();
}

/** Iranian IBAN (Sheba): IR + 24 digits with a valid ISO 13616 mod-97 checksum. */
export function isValidSheba(input: string): boolean {
  const s = normalizeSheba(input);
  if (!/^IR\d{24}$/.test(s)) return false;
  // Move country code + check digits to the end; letters → numbers (I=18, R=27).
  const rearranged = s.slice(4) + '1827' + s.slice(2, 4);
  let rem = 0;
  for (const ch of rearranged) rem = (rem * 10 + Number(ch)) % 97;
  return rem === 1;
}

export const shebaSchema = z
  .string()
  .transform(normalizeSheba)
  .refine(isValidSheba, { message: 'شماره شبا معتبر نیست. شبا با IR شروع می‌شود و ۲۴ رقم دارد.' });

/** Positive whole Toman amount (accepts Persian-digit strings). */
export const tomanSchema = z
  .union([z.number(), z.string().transform((v) => Number(toAsciiDigits(v).replace(/[,٬\s]/g, '')))])
  .pipe(z.number().int('مبلغ باید عدد صحیح (تومان) باشد.').positive('مبلغ باید بیشتر از صفر باشد.').max(1_000_000_000, 'مبلغ بیش از حد مجاز است.'));

/** URL slug: latin/Persian letters and digits joined by single hyphens. */
export const slugSchema = z
  .string()
  .trim()
  .min(2)
  .max(120)
  .regex(/^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u, 'نامک فقط شامل حروف، اعداد و خط تیره است.');

export const WalletEntryKind = {
  Topup: 'topup',
  TuitionPayment: 'tuition_payment',
  TuitionIncome: 'tuition_income',
  ClubFee: 'club_fee',
  ChallengeFee: 'challenge_fee',
  LeagueFee: 'league_fee',
  CourseFee: 'course_fee',
  CourseEarning: 'course_earning',
  ShopOrder: 'shop_order',
  ShopRefund: 'shop_refund',
  /** A seller's share of a delivered order part (subtotal minus the platform commission). */
  ShopSale: 'shop_sale',
  Withdrawal: 'withdrawal',
  WithdrawalRefund: 'withdrawal_refund',
  /** Gateway money returned to the payer's wallet (duplicate or superseded payment). */
  Refund: 'refund',
  Adjustment: 'adjustment',
  /** A coach's share of a purchase made by one of their students (or a parent of one), per the admin's rules. */
  CoachShare: 'coach_share',
  /** A share of a purchase credited to an admin-defined beneficiary (the business owner or another party). */
  RevenueShare: 'revenue_share',
  /** A judge's fee for an evaluation the admin approved. */
  JudgeFee: 'judge_fee',
  /** A customer's payment for a training-space booking. */
  SpaceBooking: 'space_booking',
  /** Money returned for a cancelled or rejected training-space booking. */
  SpaceRefund: 'space_refund',
  /** A space owner's earning (booking minus SEKO commission), credited once the session has ended. */
  SpaceEarning: 'space_earning',
  /** A competition registration fee paid by an athlete (or parent). */
  CompetitionFee: 'competition_fee',
  /** A registration fee returned (cancellation or cancelled competition). */
  CompetitionRefund: 'competition_refund',
  /** An organizer's share of the registration fees (minus the SEKO commission), credited after the competition. */
  CompetitionEarning: 'competition_earning',
} as const;
export type WalletEntryKind = (typeof WalletEntryKind)[keyof typeof WalletEntryKind];

export const WalletEntryKindLabels: Record<WalletEntryKind, string> = {
  topup: 'شارژ کیف پول',
  tuition_payment: 'پرداخت شهریه',
  tuition_income: 'دریافت شهریه',
  club_fee: 'هزینه عضویت کلوب',
  challenge_fee: 'هزینه ثبت‌نام چالش',
  league_fee: 'هزینه ورود به لیگ',
  course_fee: 'خرید دوره',
  course_earning: 'درآمد دوره',
  shop_order: 'خرید از فروشگاه',
  shop_refund: 'بازگشت وجه سفارش',
  shop_sale: 'فروش در فروشگاه',
  withdrawal: 'برداشت از کیف پول',
  withdrawal_refund: 'بازگشت درخواست برداشت',
  refund: 'بازگشت وجه پرداخت',
  adjustment: 'اصلاح موجودی',
  coach_share: 'سهم مربی از خرید',
  revenue_share: 'سهم‌بری از خرید',
  judge_fee: 'حق‌الزحمهٔ داوری',
  space_booking: 'رزرو فضای تمرینی',
  space_refund: 'بازگشت وجه رزرو فضا',
  space_earning: 'درآمد رزرو فضا',
  competition_fee: 'هزینه ثبت‌نام مسابقه',
  competition_refund: 'بازگشت وجه ثبت‌نام مسابقه',
  competition_earning: 'درآمد برگزاری مسابقه',
};

export const WithdrawalStatus = { Pending: 'pending', Approved: 'approved', Rejected: 'rejected' } as const;
export type WithdrawalStatus = (typeof WithdrawalStatus)[keyof typeof WithdrawalStatus];

/** `expired`: left pending past the expiry window; a late gateway callback is still verified and can make it paid. */
export const PaymentStatus = { Pending: 'pending', Paid: 'paid', Failed: 'failed', Expired: 'expired' } as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

/** What a gateway payment is for; each purpose has one handler on the api. */
export const PaymentPurpose = { WalletTopup: 'wallet_topup', ShopOrder: 'shop_order', Tuition: 'tuition', ClubFee: 'club_fee', SpaceBooking: 'space_booking', CompetitionRegistration: 'competition_registration', Course: 'course' } as const;
export type PaymentPurpose = (typeof PaymentPurpose)[keyof typeof PaymentPurpose];

export const OrderStatus = {
  PendingPayment: 'pending_payment',
  Paid: 'paid',
  Processing: 'processing',
  Shipped: 'shipped',
  Delivered: 'delivered',
  Cancelled: 'cancelled',
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

export const OrderStatusLabels: Record<OrderStatus, string> = {
  pending_payment: 'در انتظار پرداخت',
  paid: 'پرداخت شد',
  processing: 'در حال آماده‌سازی',
  shipped: 'ارسال شد',
  delivered: 'تحویل شد',
  cancelled: 'لغو شد',
};

/** Fulfilment status of one seller's part of a paid order (SEKO's own items form a part too). */
export const OrderPartStatus = {
  Paid: 'paid',
  Processing: 'processing',
  Shipped: 'shipped',
  Delivered: 'delivered',
  Cancelled: 'cancelled',
} as const;
export type OrderPartStatus = (typeof OrderPartStatus)[keyof typeof OrderPartStatus];

export const OrderPartStatusLabels: Record<OrderPartStatus, string> = {
  paid: 'آمادهٔ پردازش',
  processing: 'در حال آماده‌سازی',
  shipped: 'ارسال شد',
  delivered: 'تحویل شد',
  cancelled: 'لغو شد',
};

/** A shipped seller part is settled to the seller this many days after shipping if the buyer has not confirmed. */
export const SELLER_AUTO_SETTLE_DAYS = 10;

/** Wallet limits in Toman. */
export const WALLET_LIMITS = { minTopup: 10_000, maxTopup: 50_000_000, minWithdrawal: 50_000 } as const;

/** Purchase kinds on which the admin can define a coach's revenue share (tuition already goes to the coach in full). */
export const CoachShareKinds = ['shop_order', 'club_fee'] as const;
export type CoachShareKind = (typeof CoachShareKinds)[number];
export const CoachShareKindLabels: Record<CoachShareKind, string> = { shop_order: 'خرید از فروشگاه', club_fee: 'هزینه عضویت باشگاه' };
export interface CoachShareRule {
  enabled: boolean;
  mode: 'percent' | 'fixed';
  /** Whole percent (1-100) or Toman. */
  value: number;
}

/** Non-coach parties who can earn a share of purchases; each is a record the admin manages. */
export const RevenueBeneficiaryKinds = ['business_owner', 'other'] as const;
export type RevenueBeneficiaryKind = (typeof RevenueBeneficiaryKinds)[number];
export const RevenueBeneficiaryKindLabels: Record<RevenueBeneficiaryKind, string> = { business_owner: 'صاحب کسب‌وکار', other: 'شخص یا سازمان دیگر' };

export const shareRuleSchema = z
  .object({
    enabled: z.boolean(),
    mode: z.enum(['percent', 'fixed']),
    value: z.number().int('مقدار سهم باید عدد صحیح باشد.').min(1, 'مقدار سهم باید بیشتر از صفر باشد.').max(100_000_000, 'مقدار سهم بیش از حد بزرگ است.'),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.mode === 'percent' && r.value > 100) ctx.addIssue({ code: 'custom', path: ['value'], message: 'سهم درصدی حداکثر ۱۰۰٪ است.' });
  });

/** Admin input for one beneficiary; `mobile` identifies the user whose wallet is credited. */
export const revenueBeneficiaryInput = z
  .object({
    name: z.string().trim().min(2, 'نام را وارد کنید.').max(80),
    kind: z.enum(RevenueBeneficiaryKinds),
    mobile: z.string().transform((v) => normalizeMobile(v) ?? '').refine((v) => v !== '', 'شمارهٔ موبایل معتبر نیست.'),
    active: z.boolean(),
    rules: z.object({ shop_order: shareRuleSchema, club_fee: shareRuleSchema }).partial().strict(),
  })
  .strict();
export type RevenueBeneficiaryInput = z.infer<typeof revenueBeneficiaryInput>;

type Rules = Partial<Record<CoachShareKind, CoachShareRule>>;

/** Sum of the percent shares enabled for `kind`: the coach rule, the judges (club fees) and every active beneficiary. Must stay <= 100. */
export function percentTotal(kind: CoachShareKind, coach: Rules | undefined, beneficiaries: { active: boolean; rules?: Rules }[], judgesPercent = 0): number {
  const pct = (r?: CoachShareRule) => (r?.enabled && r.mode === 'percent' ? r.value : 0);
  return pct(coach?.[kind]) + (kind === 'club_fee' ? judgesPercent : 0) + beneficiaries.reduce((n, b) => n + (b.active ? pct(b.rules?.[kind]) : 0), 0);
}

export const PERCENT_TOTAL_ERROR = 'مجموع سهم‌های درصدی (مربی، داوران و سایر ذی‌نفعان) برای یک نوع خرید نمی‌تواند از ۱۰۰٪ بیشتر شود.';
