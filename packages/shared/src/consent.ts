import { z } from 'zod';
import { ageOn } from './competition-engine';

/** Below this age a purchase, booking or competition needs a linked parent's approval. */
export const ADULT_AGE = 18;
const MIN_AGE = 3;
const MAX_AGE = 100;

const tehranToday = () => new Date(Date.now() + 3.5 * 3_600_000).toISOString().slice(0, 10);

export const isMinor = (birthDate: string, today = tehranToday()): boolean => ageOn(birthDate, today) < ADULT_AGE;

export const birthDateSchema = z.string({ message: 'تاریخ تولد را وارد کنید.' }).refine(
  (s) => {
    const age = ageOn(s, tehranToday());
    return age >= MIN_AGE && age <= MAX_AGE;
  },
  { message: 'تاریخ تولد معتبر نیست.' },
);
export const BirthDateInput = z.object({ birthDate: birthDateSchema }).strict();

export const ConsentKinds = ['booking', 'competition', 'order', 'course', 'club', 'tuition', 'challenge', 'league', 'withdrawal'] as const;
export type ConsentKind = (typeof ConsentKinds)[number];
export const ConsentKindLabels: Record<ConsentKind, string> = {
  booking: 'رزرو فضا',
  competition: 'مسابقه',
  order: 'خرید فروشگاه',
  course: 'خرید دوره',
  club: 'کلوب حرفه‌ای',
  tuition: 'شهریه',
  challenge: 'چالش',
  league: 'لیگ',
  withdrawal: 'برداشت از کیف پول',
};

/** `used`: the approval was spent on one purchase. */
export type ConsentStatus = 'pending' | 'approved' | 'rejected' | 'used';
export const ConsentStatusLabels: Record<ConsentStatus, string> = { pending: 'منتظر تأیید', approved: 'تأیید شد', rejected: 'رد شد', used: 'انجام شد' };

export interface ConsentRequestDto {
  id: string;
  kind: ConsentKind;
  title: string;
  amount: number;
  status: ConsentStatus;
  /** Where the child finishes an approved request. */
  link: string;
  askedAt: string;
  decidedAt?: string;
  child?: { id: string; name: string };
}
/** GET /consent/me */
export interface MyConsentDto {
  birthDate?: string;
  minor: boolean;
  /** An approved student without a birth date must enter it once before any payment. */
  needsBirthDate: boolean;
  hasParent: boolean;
  requests: ConsentRequestDto[];
}
export const ConsentDecision = z.object({ approve: z.boolean() }).strict();
