/** The brand slogan (v1.1 07 section 1-1). It may appear ONLY in the header, above the footer and under the Home title. */
export const SLOGAN = 'محل پرتاب به قله‌های قهرمانی';

export interface NavItem {
  to: string;
  label: string;
}

/** Header order (v1.1 08), first item rightmost in RTL. */
export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'خانه' },
  { to: '/coaches', label: 'مربیان' },
  { to: '/clubs', label: 'باشگاه‌ها' },
  { to: '/certificates', label: 'احکام' },
  { to: '/club180', label: 'کلوب ۱۸۰تایی‌ها' },
  { to: '/shop', label: 'فروشگاه' },
  { to: '/about', label: 'دربارهٔ ما' },
  { to: '/contact', label: 'ارتباط با ما' },
];

/** Footer quick links, order per v1.1 08. */
const byTo = (to: string) => NAV_ITEMS.find((i) => i.to === to)!;
export const QUICK_LINKS: NavItem[] = ['/', '/coaches', '/clubs', '/certificates', '/shop', '/club180'].map(byTo);

export const LEGAL_LINKS: NavItem[] = [
  { to: '/terms', label: 'قوانین و مقررات' },
  { to: '/privacy', label: 'حریم خصوصی' },
  { to: '/usage', label: 'شرایط استفاده' },
  { to: '/refund', label: 'سیاست بازگشت وجه' },
  { to: '/faq', label: 'سؤالات متداول' },
];

/** Admin staff roles. They use the separate admin panel, never this PWA. All other roles are end users. */
export const STAFF_ROLES = [
  'super_admin',
  'users_admin',
  'finance_admin',
  'shop_admin',
  'clubs_admin',
  'judging_admin',
  'content_admin',
  'support',
] as const;

export function isStaffRole(role: string): boolean {
  return (STAFF_ROLES as readonly string[]).includes(role);
}
