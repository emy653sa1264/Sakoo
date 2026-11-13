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
  | 'USER_NOT_FOUND'
  | 'OTP_TOO_SOON'
  | 'OTP_DAILY_LIMIT'
  | 'OTP_IP_LIMIT'
  | 'OTP_LOCKED'
  | 'TOKEN_EXPIRED'
  | 'SESSION_REVOKED'
  | 'REFRESH_REUSED'
  | 'FORBIDDEN_ROLE'
  | 'FORBIDDEN_POLICY'
  | 'ACCOUNT_NOT_APPROVED'
  | 'AUTH_INVALID_CREDENTIALS'
  | 'AUTH_INVALID_OTP'
  | 'LOGIN_LOCKED'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_BLOCKED'
  | 'ACCOUNT_UNVERIFIED'
  | 'SETTING_NOT_FOUND'
  | 'SETTING_READ_ONLY'
  | 'SPORT_NAME_TAKEN'
  | 'SPORT_SLUG_TAKEN'
  | 'CITY_NAME_TAKEN'
  | 'SELF_ACTION_FORBIDDEN'
  | 'DOCUMENT_NOT_FOUND'
  | 'DOCUMENT_TYPE_NOT_ALLOWED'
  | 'DOCUMENT_TOO_LARGE'
  | 'DOCUMENT_FORMAT_NOT_ALLOWED'
  | 'DOCUMENT_CONTENT_INVALID'
  | 'DOCUMENT_NOT_UPLOADED'
  | 'DOCUMENT_LOCKED'
  | 'DOCUMENT_UPLOAD_LIMIT'
  | 'DOCUMENT_UPLOAD_EXPIRED'
  | 'DOCUMENT_NOT_REVIEWABLE'
  | 'MOBILE_NOT_VERIFIED'
  | 'DOCUMENTS_MISSING';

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
  OTP_TOO_SOON: 'کد تأیید به‌تازگی ارسال شده است؛ لطفاً کمی صبر کنید و دوباره تلاش کنید.',
  OTP_DAILY_LIMIT: 'تعداد درخواست کد تأیید امروز به حد مجاز رسیده است؛ لطفاً بعداً تلاش کنید.',
  OTP_IP_LIMIT: 'تعداد درخواست‌های کد تأیید از این شبکه بیش از حد مجاز است؛ لطفاً بعداً تلاش کنید.',
  OTP_LOCKED: 'تعداد تلاش‌های ناموفق بیش از حد مجاز است؛ لطفاً پس از مدتی دوباره تلاش کنید.',
  TOKEN_EXPIRED: 'نشست شما منقضی شده است؛ لطفاً دوباره وارد شوید.',
  SESSION_REVOKED: 'نشست شما دیگر معتبر نیست؛ لطفاً دوباره وارد شوید.',
  REFRESH_REUSED: 'نشست شما به‌دلایل امنیتی بسته شد؛ لطفاً دوباره وارد شوید.',
  FORBIDDEN_ROLE: 'نقش شما اجازه دسترسی به این بخش را ندارد.',
  FORBIDDEN_POLICY: 'نقش شما اجازهٔ انجام این اقدام را ندارد.',
  ACCOUNT_NOT_APPROVED: 'حساب کاربری شما هنوز تأیید نشده است.',
  // Login messages never say whether the account exists or which of the two inputs was wrong.
  AUTH_INVALID_CREDENTIALS: 'کد ملی یا گذرواژه نادرست است.',
  AUTH_INVALID_OTP: 'کد تأیید نادرست است یا منقضی شده است.',
  LOGIN_LOCKED: 'تعداد تلاش‌های ناموفق ورود بیش از حد مجاز است؛ لطفاً پس از مدتی دوباره تلاش کنید.',
  ACCOUNT_SUSPENDED: 'حساب کاربری شما موقتاً تعلیق شده است؛ برای پیگیری با پشتیبانی تماس بگیرید.',
  ACCOUNT_BLOCKED: 'حساب کاربری شما مسدود شده است؛ برای پیگیری با پشتیبانی تماس بگیرید.',
  ACCOUNT_UNVERIFIED: 'شماره موبایل شما هنوز تأیید نشده است؛ لطفاً ثبت‌نام را تکمیل کنید.',
  SETTING_NOT_FOUND: 'تنظیم مورد نظر یافت نشد.',
  SETTING_READ_ONLY: 'این تنظیم فقط برای نمایش است و قابل ویرایش نیست.',
  SPORT_NAME_TAKEN: 'این رشتهٔ ورزشی قبلاً ثبت شده است.',
  SPORT_SLUG_TAKEN: 'این شناسهٔ لاتین قبلاً برای رشتهٔ دیگری استفاده شده است.',
  CITY_NAME_TAKEN: 'این شهر قبلاً در همین استان ثبت شده است.',
  SELF_ACTION_FORBIDDEN: 'تغییر وضعیت حساب خودتان مجاز نیست.',
  DOCUMENT_NOT_FOUND: 'مدرک مورد نظر یافت نشد.',
  DOCUMENT_TYPE_NOT_ALLOWED: 'این نوع مدرک برای نقش شما مجاز نیست.',
  DOCUMENT_TOO_LARGE: 'حجم فایل بیش از حد مجاز است.',
  DOCUMENT_FORMAT_NOT_ALLOWED: 'قالب فایل مجاز نیست؛ فقط قالب‌های مجاز برای این مدرک پذیرفته می‌شود.',
  DOCUMENT_CONTENT_INVALID: 'محتوای فایل با قالب اعلام‌شده مطابقت ندارد؛ لطفاً فایل معتبر بارگذاری کنید.',
  DOCUMENT_NOT_UPLOADED: 'فایل هنوز بارگذاری نشده است؛ ابتدا فایل را بارگذاری کنید.',
  DOCUMENT_LOCKED: 'این مدرک در وضعیتی است که تغییر یا حذف آن ممکن نیست.',
  DOCUMENT_UPLOAD_EXPIRED: 'مهلت بارگذاری این مدرک تمام شده است؛ لطفاً دوباره درخواست بارگذاری بدهید.',
  DOCUMENT_NOT_REVIEWABLE: 'این مدرک در وضعیتی نیست که بتوان آن را تأیید یا رد کرد.',
  MOBILE_NOT_VERIFIED: 'شماره موبایل هنوز تأیید نشده است؛ ابتدا کد تأیید را وارد کنید.',
  DOCUMENTS_MISSING: 'مدارک الزامی هنوز کامل بارگذاری نشده است.',
  DOCUMENT_UPLOAD_LIMIT: 'تعداد درخواست‌های بارگذاری مدرک بیش از حد مجاز است؛ لطفاً بعداً تلاش کنید.',
};
