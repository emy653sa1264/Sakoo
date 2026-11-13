import { OTP_LIMITS } from '../auth/otp.service';
import { DOCUMENT_TYPES, MB, SMS_CODES, type DocumentType, type SettingValueMap, type SmsCode } from './setting-schemas';

// Defaults are DATA: one constant per key. Admin edits live in the `settings` collection and win over these.

const IMAGES = ['image/jpeg', 'image/png'];
const IMAGES_AND_PDF = ['image/jpeg', 'image/png', 'application/pdf'];

/** docs/v1.1/10 §5-3: profile photo and national card JPG/PNG 2 MB; every other document 5 MB JPG/PNG/PDF. */
export const DEFAULT_DOCUMENT_LIMITS: SettingValueMap['documents.limits'] = Object.fromEntries(
  DOCUMENT_TYPES.map((t: DocumentType) => [
    t,
    t === 'profile_photo' || t === 'national_card'
      ? { maxBytes: 2 * MB, mime: [...IMAGES] }
      : { maxBytes: 5 * MB, mime: [...IMAGES_AND_PDF] },
  ]),
) as SettingValueMap['documents.limits'];

export const DEFAULT_OTP_LIMITS: SettingValueMap['otp.limits'] = { ...OTP_LIMITS };

const DAILY_CAPS = [1, 5, 1, 1, 1, 10, 10, 5, 1, 1, 1, 3, 1, 1, 1];
export const DEFAULT_SMS_LIMITS: SettingValueMap['sms.limits'] = {
  quietHours: { start: '08:00', end: '22:00' }, // the SEND window
  perTemplate: Object.fromEntries(SMS_CODES.map((c, i) => [c, { enabled: true, dailyCap: DAILY_CAPS[i] }])) as SettingValueMap['sms.limits']['perTemplate'],
};

/** docs/v1.1/13 with the integration-spec corrections (SMS-01 carries no code; SMS-07 says the time REMAINING). */
export const DEFAULT_SMS_TEMPLATES: Record<SmsCode, string> = {
  'SMS-01': 'ثبت‌نام شما در سکو انجام شد.',
  'SMS-02': 'کد ورود سکو: {code} — اعتبار ۲ دقیقه',
  'SMS-03': 'مدارک شما تأیید شد. به پنل خود وارد شوید.',
  'SMS-04': 'مدارک شما رد شد. دلیل: {reason}',
  'SMS-05': 'حکم {type} شما صادر شد. کد رهگیری: {code}',
  'SMS-06': 'پرونده {id} به شما ارجاع شد. مهلت: ۷۲ ساعت',
  'SMS-07': 'پرونده {id}: ۴۸ ساعت از مهلت باقی مانده است.',
  'SMS-08': 'مهلت پرونده {id} پایان یافت و به داور دیگر ارجاع شد.',
  'SMS-09': 'شهریهٔ {month} سررسید شده است. مبلغ: {amount}',
  'SMS-10': 'سفارش {id} ثبت شد. مبلغ: {amount}',
  'SMS-11': 'سفارش {id} ارسال شد. کد رهگیری: {code}',
  'SMS-12': 'پیام شما ثبت شد. شمارهٔ پیگیری: {code}',
  'SMS-13': 'حکم شما تا ۳۰ روز دیگر منقضی می‌شود.',
  'SMS-14': 'پروانهٔ باشگاه تا ۳۰ روز دیگر منقضی می‌شود.',
  'SMS-15': 'حق‌الزحمهٔ دورهٔ {period} واریز شد. مبلغ: {amount}',
};

/** Never invent contact details: the admin fills these in (docs/v1.1/09 still has [تکمیل شود] placeholders). */
export const DEFAULT_CONTACT_INFO: SettingValueMap['contact.info'] = {
  address: '', phone: '', mobile: '', email: '', hours: '', instagram: '', telegram: '', youtube: '',
  aparat: '', inamadUrl: '', registrationNumber: '', introText: '',
};

export const DEFAULT_VERSION_POLICY: SettingValueMap['app.versionPolicy'] = { minSupportedBuild: 0 };

export const DEFAULTS: SettingValueMap = {
  'documents.limits': DEFAULT_DOCUMENT_LIMITS,
  'otp.limits': DEFAULT_OTP_LIMITS,
  'sms.limits': DEFAULT_SMS_LIMITS,
  'sms.templates': DEFAULT_SMS_TEMPLATES,
  'contact.info': DEFAULT_CONTACT_INFO,
  'app.versionPolicy': DEFAULT_VERSION_POLICY,
};
