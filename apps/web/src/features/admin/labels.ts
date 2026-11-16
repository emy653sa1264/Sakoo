import type { ApplicantRole, ApplicationItemKey, RegistrationStatus } from '@seko/shared';
import { Building2, FileText, Heart, Network, Store, User, type LucideIcon } from 'lucide-react';

export const ROLE_LABEL: Record<ApplicantRole, string> = {
  student: 'هنرجو',
  parent: 'والدین',
  coach: 'مربی',
  club_manager: 'مدیر باشگاه',
  legal_entity: 'شخص حقوقی',
  seller: 'فروشنده',
};

/** Board 06 role column icons. */
export const ROLE_ICON: Record<ApplicantRole, LucideIcon> = {
  coach: FileText,
  club_manager: Building2,
  legal_entity: Network,
  parent: Heart,
  student: User,
  seller: Store,
};

/** Display order of roles (board 06 weekly bars). */
export const ROLE_ORDER: ApplicantRole[] = ['student', 'parent', 'coach', 'club_manager', 'legal_entity', 'seller'];

/** Status tabs above the queue, in board order. */
export const STATUS_TABS: { status: RegistrationStatus; label: string }[] = [
  { status: 'pending', label: 'در انتظار بررسی' },
  { status: 'correction_required', label: 'نیاز به اصلاح' },
  { status: 'approved', label: 'تأییدشده' },
  { status: 'rejected', label: 'ردشده' },
];

/** Short labels used in the queue rows (board shows «در انتظار»). */
export const ROW_STATUS_LABEL: Record<RegistrationStatus, string> = {
  pending: 'در انتظار',
  correction_required: 'نیاز به اصلاح',
  approved: 'تأیید شد',
  rejected: 'رد شد',
};

/** Document names (viewer caption). */
export const DOC_LABEL: Record<ApplicationItemKey, string> = {
  personal: 'اطلاعات هویتی',
  photo: 'عکس ۳×۴',
  certificate: 'گواهی مربیگری',
  license: 'مجوز باشگاه',
  appointment: 'حکم انتصاب',
  nationalCard: 'کارت ملی',
  businessLicense: 'جواز کسب',
};

/** Checklist sentence per reviewable item. */
export const CHECK_LABEL: Record<ApplicationItemKey, string> = {
  personal: 'نام و اطلاعات هویتی با کد ملی یکسان است',
  photo: 'عکس ۳×۴ مطابق استاندارد',
  certificate: 'گواهی مربیگری خوانا و معتبر است',
  license: 'مجوز باشگاه خوانا و معتبر است',
  appointment: 'حکم انتصاب خوانا و معتبر است',
  nationalCard: 'تصویر کارت ملی خوانا است',
  businessLicense: 'جواز کسب خوانا و معتبر است',
};

export const APPLY_LABEL: Record<ApplicantRole, string> = {
  student: 'درخواست نقش هنرجو',
  parent: 'درخواست نقش والدین',
  coach: 'درخواست نقش مربی',
  club_manager: 'درخواست نقش مدیر باشگاه',
  legal_entity: 'درخواست نقش شخص حقوقی',
  seller: 'درخواست نقش فروشنده',
};

export const STATUS_LONG: Record<RegistrationStatus, string> = {
  pending: 'در انتظار بررسی',
  correction_required: 'نیاز به اصلاح',
  approved: 'تأیید شد',
  rejected: 'رد شد',
};
