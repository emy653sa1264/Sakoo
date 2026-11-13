// Single catalog of client-facing error messages (Persian). Later tasks extend ErrorCode and this map together.
export type ErrorCode =
  | 'NOT_FOUND'
  | 'VALIDATION_FAILED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'INTERNAL_ERROR'
  | 'CSRF_HEADER_REQUIRED';

export const messages: Record<ErrorCode, string> = {
  NOT_FOUND: 'مورد درخواستی یافت نشد.',
  VALIDATION_FAILED: 'اطلاعات واردشده معتبر نیست.',
  UNAUTHORIZED: 'برای ادامه باید وارد حساب کاربری شوید.',
  FORBIDDEN: 'شما اجازه انجام این کار را ندارید.',
  INTERNAL_ERROR: 'خطای داخلی سرور رخ داد. لطفاً دوباره تلاش کنید.',
  CSRF_HEADER_REQUIRED: 'سرایند امنیتی درخواست وجود ندارد.',
};
