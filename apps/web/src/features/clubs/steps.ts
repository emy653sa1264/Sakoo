import type { ClubStatus } from '@seko/shared';
import { Award, Check, CreditCard, Eye, ShieldCheck, UserPlus, Video, type LucideIcon } from 'lucide-react';
import { faDate, faInt, faMoney, faNum } from '@/lib/format';
import type { Membership, ProClub } from './types';

export type StepState = 'done' | 'current' | 'upcoming' | 'failed';

export interface PathStep {
  key: 'register' | 'payment' | 'video' | 'review' | 'result' | 'certificate';
  title: string;
  sub: string;
  state: StepState;
  icon: LucideIcon;
}

/** `۲۰ آبان` (Jalali day + month, no year), as on board 07. */
export function dayMonth(d: string | Date): string {
  return faDate(d).split(' ').slice(0, 2).join(' ');
}

/** `۴۹۰ هزار تومان` for round thousands, otherwise the full amount. */
export function feeLabel(toman: number): string {
  if (toman === 0) return 'رایگان';
  if (toman % 1000 === 0 && toman < 1_000_000) return `${faInt(toman / 1000)} هزار تومان`;
  return faMoney(toman);
}

const historyAt = (m: Membership, status: ClubStatus) => m.history.filter((h) => h.status === status).at(-1)?.at;

/** Index of the current step per status; `failedAt` marks the result step red. */
const PROGRESS: Record<ClubStatus, { current: number; failedAt?: number }> = {
  not_registered: { current: 0 },
  registered: { current: 1 },
  payment_pending: { current: 1 },
  payment_completed: { current: 2 },
  video_pending: { current: 2 },
  under_review: { current: 3 },
  correction_required: { current: 2, failedAt: 4 },
  rejected: { current: 5, failedAt: 4 },
  approved: { current: 5 },
  certificate_issued: { current: 6 },
};

/** The six-step «مسیر عضویت و گواهی» of board 07 for a membership (or none yet). */
export function membershipSteps(club: ProClub, m: Membership | undefined): PathStep[] {
  const status: ClubStatus = m?.status ?? 'not_registered';
  const { current, failedAt } = PROGRESS[status];
  const registeredAt = m ? historyAt(m, 'registered') : undefined;
  const paidAt = m?.payment?.paidAt;
  const videoAt = m?.video?.submittedAt;
  const resultSub =
    status === 'correction_required' ? 'نیاز به اصلاح' : status === 'rejected' ? 'رد شد' : m?.review?.at && current > 4 ? dayMonth(m.review.at) : 'تأیید یا اصلاح';

  const steps: Omit<PathStep, 'state'>[] = [
    { key: 'register', title: 'ثبت‌نام', sub: registeredAt ? dayMonth(registeredAt) : 'انتخاب رشته', icon: UserPlus },
    { key: 'payment', title: 'پرداخت', sub: paidAt && current > 1 ? dayMonth(paidAt) : feeLabel(club.fee), icon: CreditCard },
    { key: 'video', title: 'ارسال ویدیو', sub: videoAt && current !== 2 ? dayMonth(videoAt) : 'طبق استاندارد', icon: Video },
    {
      key: 'review',
      title: 'داوری',
      sub: status === 'under_review' && m?.reviewDueAt ? `تا ${dayMonth(m.reviewDueAt)}` : `تا ${faNum(club.reviewDays)} روز کاری`,
      icon: Eye,
    },
    { key: 'result', title: 'نتیجه', sub: resultSub, icon: ShieldCheck },
    { key: 'certificate', title: 'صدور گواهی', sub: m?.certificateCode ?? 'شماره و QR', icon: Award },
  ];

  return steps.map((s, i) => {
    let state: StepState = i < current ? 'done' : i === current ? 'current' : 'upcoming';
    if (failedAt === i) state = 'failed';
    // A correction re-opens the video step, but review already happened once.
    if (status === 'correction_required' && i === 3) state = 'done';
    if (status === 'rejected' && i === 5) state = 'upcoming';
    return { ...s, state };
  });
}

export type JoinStep = 'info' | 'payment' | 'video' | 'done';

/** Which screen of the join flow the user should see for a membership. */
export function joinStepFor(m: Membership | undefined): JoinStep {
  switch (m?.status) {
    case undefined:
    case 'not_registered':
    case 'rejected':
      return 'info';
    case 'registered':
    case 'payment_pending':
      return 'payment';
    case 'payment_completed':
    case 'video_pending':
    case 'correction_required':
      return 'video';
    default:
      return 'done';
  }
}

/** «وضعیت فعلی شما» card text (board 07 hero). */
export function currentHeadline(m: Membership): { title: string; lines: string[] } {
  const lines: string[] = [];
  const v = m.video?.submittedAt;
  switch (m.status) {
    case 'registered':
    case 'not_registered':
      return { title: 'در انتظار پرداخت حق عضویت', lines: [] };
    case 'payment_pending':
      return { title: 'پرداخت کامل نشده است', lines: [] };
    case 'payment_completed':
    case 'video_pending':
      return { title: 'منتظر ارسال ویدیوی شما', lines: m.payment?.paidAt ? [`پرداخت: ${dayMonth(m.payment.paidAt)}`] : [] };
    case 'under_review':
      if (v) lines.push(`ارسال: ${dayMonth(v)}`);
      if (m.reviewDueAt) lines.push(`نتیجه تا: ${dayMonth(m.reviewDueAt)}`);
      return { title: 'ویدیو در حال داوری', lines };
    case 'correction_required':
      return { title: 'ویدیو نیاز به اصلاح دارد', lines: m.review?.at ? [`نتیجه: ${dayMonth(m.review.at)}`] : [] };
    case 'approved':
      return { title: 'تأیید شد؛ گواهی در حال صدور', lines: m.review?.at ? [`تأیید: ${dayMonth(m.review.at)}`] : [] };
    case 'rejected':
      return { title: 'درخواست رد شد', lines: m.review?.at ? [`نتیجه: ${dayMonth(m.review.at)}`] : [] };
    case 'certificate_issued':
      return { title: 'گواهی صادر شد', lines: m.certificateCode ? [`شماره: ${m.certificateCode}`] : [] };
  }
}

/** Icon for a done step. */
export const DONE_ICON = Check;
