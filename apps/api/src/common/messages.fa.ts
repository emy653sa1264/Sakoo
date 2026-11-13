// Single catalog of client-facing error messages (Persian). Later tasks extend ErrorCode and this map together.
export type ErrorCode =
  | 'NOT_FOUND'
  | 'VALIDATION_FAILED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'INTERNAL_ERROR'
  | 'CSRF_HEADER_REQUIRED'
  | 'BAD_REQUEST'
  | 'RATE_LIMITED'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'METHOD_NOT_ALLOWED'
  | 'CONFLICT'
  | 'SERVICE_UNAVAILABLE'
  | 'NATIONAL_ID_TAKEN'
  | 'MOBILE_TAKEN'
  | 'INVALID_STATUS_TRANSITION'
  | 'USER_NOT_FOUND';

export const messages: Record<ErrorCode, string> = {
  SERVICE_UNAVAILABLE: 'سرویس موقتاً در دسترس نیست؛ لطفاً دقایقی دیگر دوباره تلاش کنید.',
  NOT_FOUND: 'مورد درخواستی یافت نشد.',
  VALIDATION_FAILED: 'اطلاعات واردشده معتبر نیست.',
  UNAUTHORIZED: 'برای ادامه باید وارد حساب کاربری شوید.',
  FORBIDDEN: 'شما اجازه انجام این کار را ندارید.',
  INTERNAL_ERROR: 'خطای داخلی سرور رخ داد. لطفاً دوباره تلاش کنید.',
  CSRF_HEADER_REQUIRED: 'سرایند امنیتی درخواست وجود ندارد.',
  BAD_REQUEST: 'درخواست نامعتبر است.',
  RATE_LIMITED: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.',
  PAYLOAD_TOO_LARGE: 'حجم درخواست بیش از حد مجاز است.',
  UNSUPPORTED_MEDIA_TYPE: 'نوع محتوای درخواست پشتیبانی نمی‌شود.',
  METHOD_NOT_ALLOWED: 'این روش درخواست برای این مسیر مجاز نیست.',
  CONFLICT: 'درخواست با وضعیت فعلی تداخل دارد.',
  NATIONAL_ID_TAKEN: 'این کد ملی قبلاً ثبت شده است.',
  MOBILE_TAKEN: 'این شماره موبایل قبلاً ثبت شده است.',
  INVALID_STATUS_TRANSITION: 'تغییر وضعیت حساب در حالت فعلی مجاز نیست.',
  USER_NOT_FOUND: 'کاربر یافت نشد.',
};
