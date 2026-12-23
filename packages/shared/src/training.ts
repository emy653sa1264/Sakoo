import { z } from 'zod';
import { normalizePersianText, toAsciiDigits } from './normalize';

export const AttendanceStatus = { Present: 'present', Absent: 'absent', Late: 'late' } as const;
export type AttendanceStatus = (typeof AttendanceStatus)[keyof typeof AttendanceStatus];
export const AttendanceStatuses = ['present', 'absent', 'late'] as const;

export const NotificationType = {
  RegistrationApproved: 'registration_approved',
  RegistrationRejected: 'registration_rejected',
  RegistrationCorrection: 'registration_correction',
  StudentRequest: 'student_request',
  ClassEnrolled: 'class_enrolled',
  AttendanceRecorded: 'attendance_recorded',
  ProgramAssigned: 'program_assigned',
  ProgressUpdated: 'progress_updated',
  BadgeAwarded: 'badge_awarded',
  ParentLinked: 'parent_linked',
  ClubMembershipStatus: 'club_membership_status',
  ClubVideoSubmitted: 'club_video_submitted',
  ClubCertificateIssued: 'club_certificate_issued',
  ClubAppealFiled: 'club_appeal_filed',
  ClubAppealDecided: 'club_appeal_decided',
  WithdrawalDecided: 'withdrawal_decided',
  OrderStatusChanged: 'order_status_changed',
  SellerOrderPaid: 'seller_order_paid',
  OrderPartShipped: 'order_part_shipped',
  OrderPartCancelled: 'order_part_cancelled',
  ClubInvite: 'club_invite',
  TuitionReceived: 'tuition_received',
  TuitionReminder: 'tuition_reminder',
  MessageReceived: 'message_received',
  StudentAddedCoach: 'student_added_coach',
  CoachInvitedStudent: 'coach_invited_student',
  CoachInviteAccepted: 'coach_invite_accepted',
  SpaceStatusChanged: 'space_status_changed',
  BookingCreated: 'booking_created',
  BookingConfirmed: 'booking_confirmed',
  BookingRejected: 'booking_rejected',
  BookingCancelled: 'booking_cancelled',
  BookingCompleted: 'booking_completed',
  ConsentRequested: 'consent_requested',
  ConsentDecided: 'consent_decided',
  ClubAnnouncement: 'club_announcement',
} as const;
export type NotificationType = (typeof NotificationType)[keyof typeof NotificationType];

/** Skill catalog (keys are stable; names as on board 05). Coaches may also record custom skills. */
export const SKILLS = [
  { key: 'split-180', name: 'اسپلیت ۱۸۰ درجه', disciplines: ['taekwondo', 'wushu', 'kungfu', 'karate'] },
  { key: 'poomsae-3', name: 'پومسه ۳', disciplines: ['taekwondo'] },
  { key: 'poomsae-4', name: 'پومسه ۴', disciplines: ['taekwondo'] },
  { key: 'spin-kick-360', name: 'ضربهٔ چرخشی ۳۶۰', disciplines: ['taekwondo', 'wushu', 'kungfu'] },
  { key: 'ap-chagi', name: 'آپ‌چاگی', disciplines: ['taekwondo'] },
  { key: 'dollyo-chagi', name: 'دولیو چاگی', disciplines: ['taekwondo'] },
  { key: 'taolu-basic', name: 'تالو پایه', disciplines: ['wushu'] },
  { key: 'sanda-combo', name: 'ترکیب ضربات ساندا', disciplines: ['wushu'] },
  { key: 'horse-stance', name: 'ایستای اسب', disciplines: ['kungfu', 'wushu'] },
  { key: 'balance', name: 'تعادل روی یک پا', disciplines: ['taekwondo', 'wushu', 'kungfu', 'karate'] },
] as const;
export const skillName = (key: string): string | undefined => SKILLS.find((s) => s.key === key)?.name;

/** Persian belt names a coach may assign (free text is also allowed). */
export const BELTS = ['سفید', 'زرد', 'نارنجی', 'سبز', 'آبی', 'قرمز', 'مشکی'] as const;

const text = (min: number, max: number) => z.string().transform(normalizePersianText).pipe(z.string().min(min).max(max));
const time = z
  .string()
  .transform(toAsciiDigits)
  .pipe(z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, 'ساعت باید به شکل ۱۶:۰۰ باشد.'));
const toman = z.number().int().min(0).max(1_000_000_000);
const id = z.string().min(1).max(64);
const skillKey = z.string().regex(/^[a-z0-9-]{2,40}$/, 'کلید مهارت معتبر نیست.');

export const ScheduleSlot = z
  .object({ weekday: z.number().int().min(0).max(6), start: time, end: time })
  .refine((s) => s.start < s.end, { message: 'ساعت پایان باید بعد از شروع باشد.', path: ['end'] });

const classFields = {
  title: text(2, 80),
  disciplineId: id,
  level: text(2, 40).optional(),
  location: text(2, 80).optional(),
  schedule: z.array(ScheduleSlot).min(1).max(7),
  capacity: z.number().int().min(1).max(200),
  feeToman: toman,
};
export const ClassInput = z.object(classFields);
export type ClassInput = z.infer<typeof ClassInput>;
export const ClassPatch = z
  .object(classFields)
  .partial()
  .refine((p) => Object.keys(p).length > 0, { message: 'هیچ تغییری ارسال نشده است.' });
export type ClassPatch = z.infer<typeof ClassPatch>;

export const EnrollInput = z.object({ studentIds: z.array(id).min(1).max(200) });

export const DateParam = z
  .string()
  .transform(toAsciiDigits)
  .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاریخ معتبر نیست.'));

export const AttendanceInput = z.object({
  records: z
    .array(z.object({ studentId: id, status: z.enum(AttendanceStatuses) }))
    .min(1)
    .max(200)
    .refine((r) => new Set(r.map((x) => x.studentId)).size === r.length, { message: 'هر هنرجو فقط یک بار ثبت شود.' }),
});
export type AttendanceInput = z.infer<typeof AttendanceInput>;

export const ProgressInput = z
  .object({
    skillKey,
    skillName: text(2, 60).optional(),
    value: z.number().int().min(0).max(100),
    note: text(1, 300).optional(),
  })
  .refine((p) => skillName(p.skillKey) || p.skillName, { message: 'نام مهارت را وارد کنید.', path: ['skillName'] });
export type ProgressInput = z.infer<typeof ProgressInput>;

export const BadgeInput = z.object({ title: text(2, 60), key: skillKey.optional() });

export const StudentPatch = z
  .object({ belt: text(2, 30).optional(), level: text(2, 40).optional() })
  .refine((p) => p.belt !== undefined || p.level !== undefined, { message: 'هیچ تغییری ارسال نشده است.' });

export const ProgramItem = z.object({
  week: z.number().int().min(1).max(52),
  title: text(2, 80),
  detail: text(1, 120).optional(),
  durationMin: z.number().int().min(1).max(240).optional(),
});
const programFields = {
  title: text(2, 80),
  disciplineId: id,
  level: text(2, 40).optional(),
  description: text(2, 300).optional(),
  weeks: z.number().int().min(1).max(52),
  sessionsPerWeek: z.number().int().min(1).max(7),
  items: z.array(ProgramItem).max(400),
};
export const ProgramInput = z
  .object(programFields)
  .refine((p) => p.items.every((i) => i.week <= p.weeks), { message: 'هفتهٔ تمرین از طول برنامه بیشتر است.', path: ['items'] });
export type ProgramInput = z.infer<typeof ProgramInput>;
/** Create a program: either from a template (optionally overriding fields) or from scratch. */
export const ProgramCreateInput = z.union([
  z.object({ templateId: id, title: text(2, 80).optional() }),
  ProgramInput,
]);
export const ProgramPatch = z
  .object(programFields)
  .partial()
  .refine((p) => Object.keys(p).length > 0, { message: 'هیچ تغییری ارسال نشده است.' });
export const AssignInput = z
  .object({ studentIds: z.array(id).max(200).optional(), classIds: z.array(id).max(50).optional() })
  .refine((a) => (a.studentIds?.length ?? 0) + (a.classIds?.length ?? 0) > 0, { message: 'هنرجو یا کلاسی انتخاب نشده است.' });

/** A student adds another coach by the coach's 4-digit code (Persian digits accepted). */
export const StudentAddCoachInput = z.object({
  coachCode: z.string().transform((v) => toAsciiDigits(v).trim()).pipe(z.string().regex(/^\d{4}$/, 'کد ۴ رقمی مربی را وارد کنید.')),
});
export type StudentAddCoachInput = z.infer<typeof StudentAddCoachInput>;

export const LinkCodeInput = z.object({
  code: z.string().transform(toAsciiDigits).pipe(z.string().regex(/^\d{6}$/, 'کد ۶ رقمی را وارد کنید.')),
});
