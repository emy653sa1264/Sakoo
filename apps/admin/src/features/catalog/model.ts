export const NAME_MIN = 2;
export const NAME_MAX = 60;
export const MAX_ORDER = 9999;

/** Arabic yeh/kaf -> Persian; collapses runs of spaces. ZWNJ is kept (it is meaningful in Persian names). */
export function normalizeName(s: string): string {
  return s.replace(/\u064A/g, '\u06CC').replace(/\u0643/g, '\u06A9').replace(/\s+/g, ' ').trim();
}

export function nameError(raw: string): string | null {
  const n = normalizeName(raw);
  if (n.length < NAME_MIN) return 'نام باید دست‌کم ۲ نویسه باشد';
  if (n.length > NAME_MAX) return 'نام نباید بیشتر از ۶۰ نویسه باشد';
  return null;
}

/** Optional: latin lowercase letters/digits separated by single hyphens. */
export function slugError(raw: string): string | null {
  const s = raw.trim();
  if (s === '') return null;
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) ? null : 'شناسه باید لاتین، با حروف کوچک و خط تیره باشد';
}

export function parseOrder(raw: string): number | null {
  const s = raw.trim().replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
  if (!/^\d{1,4}$/.test(s)) return null;
  return Number(s);
}
export const ORDER_MSG = 'ترتیب باید عدد صحیح بین ۰ تا ۹۹۹۹ باشد';

export const TABS = [
  { to: '/sports', label: 'رشته‌ها' },
  { to: '/cities', label: 'شهرها' },
] as const;
