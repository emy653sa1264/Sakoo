import type { Role } from '../users/account-status';

export type EndUserRole = 'student' | 'trainer' | 'club_manager' | 'organization' | 'referee';
export const END_USER_ROLES: readonly EndUserRole[] = ['student', 'trainer', 'club_manager', 'organization', 'referee'];

/** The ONE place that holds panel menu labels (Persian). */
const LABELS = {
  // shared
  dashboard: 'داشبورد',
  settings: 'تنظیمات',
  reports: 'گزارش‌ها',
  support: 'پیام‌ها و پشتیبانی',
  profile: 'پروفایل من',
  // student (docs/v1.1/02)
  my_coach: 'مربی من',
  training_history: 'سابقهٔ تمرین',
  certificate_request: 'درخواست حکم',
  my_certificates: 'احکام من',
  my_orders: 'سفارش‌های من',
  wallet: 'کیف پول و تراکنش‌ها',
  favorites: 'علاقه‌مندی‌ها',
  // club manager (docs/v1.1/03)
  club_profile: 'پروفایل باشگاه',
  club_students: 'هنرجویان باشگاه',
  club_coaches: 'مربیان باشگاه',
  classes_schedule: 'کلاس‌ها و برنامهٔ هفتگی',
  tuition_finance: 'شهریه و مالی',
  documents: 'مدارک و مجوزها',
  // organization (docs/v1.1/04)
  org_profile: 'پروفایل سازمان',
  introduction_letters: 'معرفی‌نامه و مدارک',
  covered_coaches: 'مربیان تحت پوشش',
  covered_students: 'هنرجویان تحت پوشش',
  invoices_settlement: 'فاکتورها و تسویه',
  contracts: 'قراردادها',
  // referee (docs/v1.1/05)
  judging_queue: 'صف داوری',
  case_under_review: 'پروندهٔ در حال داوری',
  my_votes: 'سابقهٔ آرای من',
  conflict_of_interest: 'تعارض منافع',
  fees_settlement: 'حق‌الزحمه و تسویه',
  // trainer (docs/04 section 17, bullet lines 71-87)
  students: 'مدیریت هنرجویان',
  add_student: 'ثبت هنرجوی جدید',
  registration_requests: 'درخواست‌های ثبت‌نام',
  training_plan: 'مدیریت برنامه تمرین',
  daily_training_report: 'ثبت گزارش روزانه تمرین',
  student_history: 'سوابق هنرجویان',
  clubs: 'مدیریت کلوب‌ها',
  issued_certificates: 'احکام صادرشده',
  sales: 'فروش محصولات و خدمات',
  income_commission: 'درآمد و کمیسیون',
  referral_share: 'سهم معرفی هنرجویان',
  financial_report: 'گزارش مالی',
  notifications: 'اعلان‌ها',
} as const;

type Key = keyof typeof LABELS;
export interface PanelSection {
  key: string;
  label: string;
}

const keys = (...k: Key[]): PanelSection[] => k.map((key) => ({ key, label: LABELS[key] }));

export const SECTIONS: Record<EndUserRole, readonly PanelSection[]> = {
  student: keys('dashboard', 'profile', 'my_coach', 'training_history', 'certificate_request', 'my_certificates', 'my_orders', 'wallet', 'favorites', 'support', 'settings'),
  // Trainer wording follows docs/04 section 17 (a hub for approving students' certificate requests; Phase 3 settles the flow).
  trainer: keys(
    'dashboard', 'profile', 'students', 'add_student', 'registration_requests', 'training_plan', 'daily_training_report', 'student_history',
    'certificate_request', 'clubs', 'issued_certificates', 'sales', 'income_commission', 'referral_share', 'financial_report', 'notifications', 'support',
  ).map((s) => (s.key === 'certificate_request' ? { ...s, label: 'درخواست صدور حکم' } : s)),
  club_manager: keys('dashboard', 'club_profile', 'club_students', 'club_coaches', 'classes_schedule', 'tuition_finance', 'documents', 'reports', 'settings'),
  organization: keys('dashboard', 'org_profile', 'introduction_letters', 'covered_coaches', 'covered_students', 'invoices_settlement', 'contracts', 'reports', 'settings'),
  referee: keys('dashboard', 'judging_queue', 'case_under_review', 'my_votes', 'conflict_of_interest', 'fees_settlement', 'settings'),
};

export const isEndUserRole = (r: Role): r is EndUserRole => (END_USER_ROLES as readonly string[]).includes(r);
