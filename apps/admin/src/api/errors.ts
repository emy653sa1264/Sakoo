import { ApiError } from '@sakko/web-common';

export { ApiError };
export const MSG_UNAVAILABLE = 'سرویس موقتاً در دسترس نیست';
export const MSG_GENERIC = 'خطایی رخ داد؛ لطفاً دوباره تلاش کنید';

/** User-facing Persian message for any thrown value. */
export function messageOf(e: unknown): string {
  if (e instanceof ApiError) return e.status === 503 ? MSG_UNAVAILABLE : e.message;
  return MSG_GENERIC;
}
