import type { Role } from '@seko/shared';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck,
  Building2,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  Dumbbell,
  FileBadge,
  Home,
  KeyRound,
  LayoutGrid,
  Megaphone,
  Menu,
  MessageSquare,
  Network,
  Package,
  HandCoins,
  Percent,
  Receipt,
  Settings,
  ShieldCheck,
  Star,
  Ticket,
  Trophy,
  Flame,
  GraduationCap,
  Gamepad2,
  HeartHandshake,
  ChartColumn,
  Image,
  Store,
  TrendingUp,
  User,
  UserCog,
  Users,
  PieChart,
  Wallet,
  Warehouse,
  type LucideIcon,
  Medal,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Key into the layout `badges` map (count shown next to the item). */
  badgeKey?: string;
  /** Starts a collapsible menu group (set on its first item only). */
  section?: string;
  /** Exact-match active state (role home pages). */
  end?: boolean;
}

export interface TabItem extends NavItem {
  /** Opens the full navigation sheet instead of navigating. */
  more?: boolean;
}

/** URL prefix of each role area. */
export const ROLE_BASE: Record<Role, string> = {
  coach: '/coach',
  student: '/student',
  parent: '/parent',
  club_manager: '/club',
  legal_entity: '/org',
  seller: '/seller',
  super_admin: '/admin',
};

const wallet = (base: string): NavItem => ({ to: `${base}/wallet`, label: 'کیف پول', icon: Wallet });
const competitions: NavItem = { to: '/competitions', label: 'مسابقات', icon: Trophy };
const courses: NavItem = { to: '/courses', label: 'دوره‌های آموزشی', icon: GraduationCap };
const challenges: NavItem = { to: '/challenges', label: 'چالش‌ها', icon: Flame };
const game: NavItem = { to: '/game', label: 'بازی و امتیاز', icon: Gamepad2 };
/** Customer side of the training-space marketplace (every signed-in role except the super admin can book). */
const findSpaces: NavItem = { to: '/spaces', label: 'رزرو فضای تمرین', icon: Warehouse };
const myBookings: NavItem = { to: '/bookings', label: 'رزروهای من', icon: CalendarCheck };

/** Full navigation per role (desktop sidebar + mobile «بیشتر» sheet). Boards 04 & 06, Jp.txt module lists. */
export const NAV: Record<Role, NavItem[]> = {
  coach: [
    { to: '/coach', label: 'خانه', icon: Home, end: true },
    { to: '/coach/classes', label: 'کلاس‌ها', icon: CalendarDays, section: 'آموزش' },
    { to: '/coach/students', label: 'شاگردان', icon: Users, badgeKey: 'studentRequests' },
    { to: '/coach/attendance', label: 'حضور و غیاب', icon: ClipboardCheck },
    { to: '/coach/programs', label: 'برنامهٔ تمرینی', icon: ClipboardList },
    { to: '/coach/progress', label: 'گزارش پیشرفت', icon: TrendingUp },
    { to: '/coach/messages', label: 'پیام‌ها', icon: MessageSquare, badgeKey: 'unreadMessages' },
    { to: '/coach/analytics', label: 'داشبورد درآمد', icon: ChartColumn, section: 'درآمد' },
    { to: '/coach/earnings', label: 'درآمد من', icon: HandCoins },
    { to: '/coach/finance', label: 'گزارش مالی', icon: Receipt },
    wallet('/coach'),
    { to: '/coach/courses', label: 'دوره‌های من', icon: BookOpen, section: 'رشد' },
    { to: '/coach/leagues', label: 'مأموریت‌های لیگ', icon: Medal },
    { to: '/coach/competitions', label: 'مسابقات من', icon: Trophy },
    { to: '/coach/offers', label: 'پیشنهادهای تخفیفی', icon: Percent },
    { to: '/coach/spaces', label: 'فضاهای تمرینی', icon: Warehouse, section: 'فضا و رزرو' },
    { to: '/coach/bookings', label: 'رزروها', icon: CalendarCheck },
    findSpaces,
    myBookings,
    { to: '/coach/clubs', label: 'کلوب حرفه‌ای‌ها', icon: Award, section: 'سکو' },
    { to: '/shop', label: 'فروشگاه', icon: Store },
    competitions,
    courses,
    challenges,
    game,
  ],
  student: [
    { to: '/student', label: 'خانه', icon: Home, end: true },
    { to: '/student/training', label: 'تمرین', icon: ClipboardList, section: 'تمرین من' },
    { to: '/student/progress', label: 'پیشرفت', icon: TrendingUp },
    { to: '/student/badges', label: 'نشان‌ها', icon: Award },
    game,
    { to: '/student/leagues', label: 'لیگ‌ها', icon: Medal },
    { to: '/student/classes', label: 'کلاس‌ها', icon: CalendarDays },
    { to: '/student/coaches', label: 'مربیان من', icon: Users },
    { to: '/student/payments', label: 'پرداخت‌ها', icon: CreditCard, section: 'حساب و پرداخت' },
    { to: '/bookings', label: 'رزروها', icon: CalendarCheck },
    wallet('/student'),
    { to: '/student/profile', label: 'پروفایل', icon: User },
    { to: '/student/clubs', label: 'کلوب حرفه‌ای‌ها', icon: Award, section: 'سکو' },
    { to: '/shop', label: 'فروشگاه', icon: Store },
    findSpaces,
    competitions,
    courses,
    challenges,
  ],
  parent: [
    { to: '/parent', label: 'خانه', icon: Home, end: true },
    { to: '/parent/services', label: 'بخش والدین', icon: HeartHandshake },
    { to: '/parent/progress', label: 'پیشرفت', icon: TrendingUp },
    { to: '/parent/payments', label: 'پرداخت', icon: CreditCard },
    { to: '/parent/messages', label: 'پیام‌ها', icon: MessageSquare, badgeKey: 'unreadMessages' },
    wallet('/parent'),
    { to: '/parent/profile', label: 'پروفایل', icon: User },
    { to: '/shop', label: 'فروشگاه', icon: Store, section: 'سکو' },
    findSpaces,
    myBookings,
    competitions,
    courses,
    challenges,
    game,
  ],
  club_manager: [
    { to: '/club', label: 'خانه', icon: Home, end: true },
    { to: '/club/coaches', label: 'مربیان', icon: UserCog, section: 'آموزش' },
    { to: '/club/students', label: 'هنرجویان', icon: Users },
    { to: '/club/classes', label: 'کلاس‌ها', icon: CalendarDays },
    { to: '/club/programs', label: 'برنامه‌های تمرینی', icon: ClipboardList },
    { to: '/club/attendance', label: 'حضور و غیاب', icon: ClipboardCheck },
    { to: '/club/progress', label: 'گزارش پیشرفت', icon: TrendingUp },
    { to: '/club/registrations', label: 'ثبت‌نام‌ها', icon: FileBadge, badgeKey: 'pendingRegistrations', section: 'باشگاه من' },
    { to: '/club/announcements', label: 'اطلاعیه‌ها', icon: Megaphone },
    { to: '/club/competitions', label: 'مسابقات من', icon: Trophy },
    { to: '/club/offers', label: 'پیشنهادهای تخفیفی', icon: Percent },
    { to: '/club/profile', label: 'پروفایل باشگاه', icon: Building2 },
    { to: '/club/earnings', label: 'درآمد من', icon: HandCoins, section: 'درآمد' },
    { to: '/club/finance', label: 'گزارش مالی', icon: Receipt },
    wallet('/club'),
    { to: '/club/spaces', label: 'فضاهای تمرینی', icon: Warehouse, section: 'فضا و رزرو' },
    { to: '/club/bookings', label: 'رزروها', icon: CalendarCheck },
    findSpaces,
    myBookings,
    { to: '/club/clubs', label: 'کلوب حرفه‌ای‌ها', icon: Award, section: 'سکو' },
    { to: '/shop', label: 'فروشگاه', icon: Store },
    competitions,
    courses,
    challenges,
    game,
  ],
  legal_entity: [
    { to: '/org', label: 'خانه', icon: Home, end: true },
    { to: '/org/profile', label: 'پروفایل سازمان', icon: Building2 },
    { to: '/org/members', label: 'اعضا', icon: Users },
    { to: '/org/coaches', label: 'مربیان', icon: UserCog },
    { to: '/org/clubs', label: 'باشگاه‌ها', icon: Network },
    { to: '/org/classes', label: 'کلاس‌ها', icon: CalendarDays },
    { to: '/org/programs', label: 'برنامه‌های ورزشی', icon: Dumbbell },
    { to: '/org/performance', label: 'گزارش عملکرد', icon: TrendingUp },
    { to: '/org/finance', label: 'گزارش مالی', icon: Receipt },
    { to: '/org/notifications', label: 'اعلان‌ها', icon: Bell, badgeKey: 'unreadNotifications' },
    { to: '/org/access', label: 'مدیریت دسترسی', icon: KeyRound },
    wallet('/org'),
    { to: '/shop', label: 'فروشگاه', icon: Store, section: 'سکو' },
    findSpaces,
    myBookings,
    competitions,
    game,
  ],
  seller: [
    { to: '/seller', label: 'خانه', icon: Home, end: true },
    { to: '/seller/products', label: 'محصولات', icon: Package },
    { to: '/seller/orders', label: 'سفارش‌ها', icon: ClipboardList },
    { to: '/seller/store', label: 'فروشگاه من', icon: Store },
    wallet('/seller'),
    { to: '/seller/notifications', label: 'اعلان‌ها', icon: Bell, badgeKey: 'unreadNotifications' },
    { to: '/shop', label: 'فروشگاه سِکو', icon: Store, section: 'سکو' },
    findSpaces,
    myBookings,
    competitions,
    game,
  ],
  super_admin: [
    { to: '/admin', label: 'نمای کلی', icon: BarChart3, end: true },
    { to: '/admin/users', label: 'کاربران', icon: Users, section: 'کاربران و تأیید' },
    { to: '/admin/registrations', label: 'تأیید ثبت‌نام', icon: ShieldCheck, badgeKey: 'pendingRegistrations' },
    { to: '/admin/certificates', label: 'گواهی‌ها', icon: Award, badgeKey: 'pendingCertificates' },
    { to: '/admin/clubs', label: 'کلوب‌های حرفه‌ای', icon: Star },
    { to: '/admin/courses', label: 'دوره‌ها', icon: GraduationCap, section: 'محتوا و رشد' },
    { to: '/admin/leagues', label: 'لیگ‌ها', icon: Medal },
    { to: '/admin/challenges', label: 'چالش‌ها', icon: Flame },
    { to: '/admin/game', label: 'بازی و امتیاز', icon: Gamepad2 },
    { to: '/admin/competitions', label: 'مدیریت مسابقات', icon: Trophy },
    competitions,
    { to: '/admin/coupons', label: 'کوپن‌ها', icon: Ticket },
    { to: '/admin/coach-ads', label: 'تبلیغات مربیان', icon: Image },
    { to: '/admin/blog', label: 'بلاگ', icon: BookOpen },
    { to: '/admin/spaces', label: 'فضاهای تمرینی', icon: Warehouse, badgeKey: 'pendingSpaces', section: 'فضا و فروشگاه' },
    { to: '/admin/bookings', label: 'رزروها', icon: CalendarCheck },
    { to: '/admin/shop', label: 'فروشگاه', icon: Store },
    { to: '/admin/commission', label: 'کارمزد و درآمد', icon: HandCoins, section: 'مالی' },
    { to: '/admin/revenue-shares', label: 'سهم‌بری از خرید', icon: PieChart },
    { to: '/admin/withdrawals', label: 'برداشت‌ها و کیف پول‌ها', icon: Wallet, badgeKey: 'pendingWithdrawals' },
    { to: '/admin/wallet', label: 'کیف پول من', icon: Wallet },
    { to: '/admin/analytics/financial', label: 'تحلیل مالی', icon: TrendingUp, section: 'گزارش‌ها' },
    { to: '/admin/analytics/marketing', label: 'تحلیل بازاریابی', icon: Megaphone },
    { to: '/admin/reports', label: 'گزارش‌ها', icon: TrendingUp },
  ],
};

/** Items pinned to the bottom of the sidebar. */
export const NAV_FOOTER: Partial<Record<Role, NavItem[]>> = {
  super_admin: [
    { to: '/admin/notifications', label: 'اعلان‌ها', icon: Bell },
    { to: '/admin/settings', label: 'تنظیمات', icon: Settings },
  ],
};

const more: TabItem = { to: '#more', label: 'بیشتر', icon: Menu, more: true };

/** Mobile bottom tabs (board 05). */
export const MOBILE_TABS: Record<Role, TabItem[]> = {
  coach: [
    { to: '/coach', label: 'خانه', icon: Home, end: true },
    { to: '/coach/classes', label: 'کلاس‌ها', icon: CalendarDays },
    { to: '/coach/students', label: 'شاگردان', icon: Users, badgeKey: 'studentRequests' },
    { to: '/coach/finance', label: 'مالی', icon: Wallet },
    more,
  ],
  student: [
    { to: '/student', label: 'خانه', icon: Home, end: true },
    { to: '/student/training', label: 'تمرین', icon: ClipboardList },
    { to: '/student/progress', label: 'پیشرفت', icon: TrendingUp },
    { to: '/student/badges', label: 'نشان‌ها', icon: Award },
    { to: '/student/profile', label: 'پروفایل', icon: User },
  ],
  parent: [
    { to: '/parent', label: 'خانه', icon: Home, end: true },
    { to: '/parent/progress', label: 'پیشرفت', icon: TrendingUp },
    { to: '/parent/payments', label: 'پرداخت', icon: CreditCard },
    { to: '/parent/messages', label: 'پیام‌ها', icon: MessageSquare, badgeKey: 'unreadMessages' },
    { to: '/parent/profile', label: 'پروفایل', icon: User },
  ],
  club_manager: [
    { to: '/club', label: 'خانه', icon: Home, end: true },
    { to: '/club/classes', label: 'کلاس‌ها', icon: CalendarDays },
    { to: '/club/students', label: 'هنرجویان', icon: Users },
    { to: '/club/finance', label: 'مالی', icon: Wallet },
    more,
  ],
  legal_entity: [
    { to: '/org', label: 'خانه', icon: Home, end: true },
    { to: '/org/members', label: 'اعضا', icon: Users },
    { to: '/org/clubs', label: 'باشگاه‌ها', icon: Network },
    { to: '/org/performance', label: 'گزارش‌ها', icon: TrendingUp },
    more,
  ],
  seller: [
    { to: '/seller', label: 'خانه', icon: Home, end: true },
    { to: '/seller/products', label: 'محصولات', icon: Package },
    { to: '/seller/orders', label: 'سفارش‌ها', icon: ClipboardList },
    { to: '/seller/wallet', label: 'کیف پول', icon: Wallet },
    more,
  ],
  super_admin: [
    { to: '/admin', label: 'نمای کلی', icon: LayoutGrid, end: true },
    { to: '/admin/registrations', label: 'ثبت‌نام', icon: ShieldCheck, badgeKey: 'pendingRegistrations' },
    { to: '/admin/users', label: 'کاربران', icon: Users },
    { to: '/admin/shop', label: 'فروشگاه', icon: Store },
    more,
  ],
};

/** Titles of role pages that are not nav items (mobile top bar). */
export const PAGE_TITLES: Record<string, string> = {
  '/parent/link': 'افزودن فرزند',
  '/parent/attendance': 'حضور و غیاب',
  '/student/link-parent': 'اتصال والدین',
  '/student/attendance': 'حضور و غیاب',
  '/coach/invites': 'دعوت باشگاه‌ها',
  '/coach/spaces/new': 'فضای جدید',
  '/club/spaces/new': 'فضای جدید',
  '/coach/competitions/new': 'مسابقهٔ جدید',
  '/club/competitions/new': 'مسابقهٔ جدید',
  '/admin/competitions/new': 'مسابقهٔ جدید',
};

/** Mobile top bar title: an extra page's own title, else the deepest matching nav item (home items match exactly). */
export function pageTitle(role: Role, pathname: string): string | undefined {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (PAGE_TITLES[path]) return PAGE_TITLES[path];
  const match = [...NAV[role], ...(NAV_FOOTER[role] ?? [])]
    .sort((a, b) => b.to.length - a.to.length)
    .find((i) => path === i.to || (!i.end && path.startsWith(`${i.to}/`)));
  return match?.label;
}

/** Public header links (board 02). */
export const PUBLIC_NAV: { to: string; label: string; soon?: boolean }[] = [
  { to: '/', label: 'خانه' },
  { to: '/professional-clubs', label: 'کلوب حرفه‌ای‌ها' },
  { to: '/spaces', label: 'فضاهای تمرینی' },
  { to: '/shop', label: 'فروشگاه' },
  { to: '/competitions', label: 'مسابقات' },
  { to: '/blog', label: 'بلاگ' },
  { to: '/terms', label: 'قوانین سایت' },
  { to: '/about', label: 'درباره ما' },
];

/** Landing path for a user: their active approved role area, else the registration status page. */
/**
 * A `?next=` redirect target that provably stays on this site, or null.
 * Checked structurally (resolved against our origin), not by prefix: browsers treat "/\evil.com" like "//evil.com".
 */
export function safeNext(next: string | null): string | null {
  if (!next || !next.startsWith('/')) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(next);
  } catch {
    return null;
  }
  // eslint-disable-next-line no-control-regex
  if (decoded.startsWith('//') || /[\\\u0000-\u001f]/.test(decoded)) return null;
  try {
    const u = new URL(next, window.location.origin);
    return u.origin === window.location.origin ? u.pathname + u.search + u.hash : null;
  } catch {
    return null;
  }
}

export function homePathFor(user:{ roles: { role: Role; status: string }[]; activeRole?: Role } | null): string {
  if (!user) return '/login';
  const approved = user.roles.filter((r) => r.status === 'approved').map((r) => r.role);
  const role = user.activeRole && approved.includes(user.activeRole) ? user.activeRole : approved[0];
  return role ? ROLE_BASE[role] : user.roles.length ? '/register/status' : '/register';
}
