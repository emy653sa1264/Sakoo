import { Controller, Get, Module, Param } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection, Types } from 'mongoose';
import { z } from 'zod';
import { OnboardingRoles, type OnboardingDto, type OnboardingRole, type OnboardingStep } from '@seko/shared';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';

type Step = Omit<OnboardingStep, 'done'> & { check: () => Promise<boolean> };
const step = (key: string, label: string, hint: string, to: string, action: string, check: () => Promise<boolean>): Step => ({ key, label, hint, to, action, check });

/** «شروع کار»: every tick is derived from real data, never stored. */
@Controller('onboarding')
export class OnboardingController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  private async has(collection: string, filter: Record<string, unknown>) {
    return !!(await this.connection.collection(collection).findOne(filter, { projection: { _id: 1 } }));
  }

  private steps(role: OnboardingRole, id: Types.ObjectId): Step[] {
    const has = (c: string, f: Record<string, unknown>) => () => this.has(c, f);
    const either = (...checks: (() => Promise<boolean>)[]) => async () => (await Promise.all(checks.map((c) => c()))).some(Boolean);
    const children = async () => (await this.connection.collection('parent_links').find({ parentId: id }).toArray()).map((l) => l.studentId as Types.ObjectId);
    switch (role) {
      case 'coach':
        return [
          step('class', 'ساخت اولین کلاس', 'کلاس‌ها پایهٔ حضور و غیاب و شهریه‌اند.', '/coach/classes/new', 'ساخت کلاس', has('training_classes', { coachId: id })),
          step('students', 'افزودن شاگرد', 'با کد مربی یا ثبت مستقیم، شاگردان را اضافه کنید.', '/coach/students', 'شاگردان', has('coach_links', { coachId: id, status: 'active' })),
          step('attendance', 'ثبت اولین حضور و غیاب', 'والدین حضور فرزندشان را می‌بینند.', '/coach/attendance', 'حضور و غیاب', has('class_sessions', { coachId: id, recordedAt: { $exists: true } })),
          step('publish', 'انتشار دوره یا تبلیغ', 'از دوره‌ها درآمد بگیرید و خودتان را معرفی کنید.', '/coach/courses', 'دوره‌های من', either(has('courses', { coachId: id }), has('coach_ads', { coachId: id }))),
        ];
      case 'student':
        return [
          step('coach', 'اتصال به مربی', 'کد مربی خود را وارد کنید.', '/student/coaches', 'مربیان من', has('coach_links', { studentId: id, status: 'active' })),
          step('class', 'عضویت در کلاس', 'مربی شما را به کلاس اضافه می‌کند.', '/student/classes', 'کلاس‌ها', has('training_classes', { studentIds: id })),
          step('learn', 'شروع یک دوره یا چالش', 'تمرین را از همین امروز شروع کنید.', '/challenges', 'دیدن چالش‌ها', either(has('course_enrollments', { userId: id, paid: true }), has('challenge_entries', { userId: id, paid: true }))),
          step('badge', 'دریافت اولین نشان', 'با پیشرفت در مهارت‌ها نشان می‌گیرید.', '/student/progress', 'پیشرفت من', has('badges', { studentId: id })),
        ];
      case 'parent':
        return [
          step('child', 'اتصال فرزند', 'کد ۶ رقمی را از حساب فرزندتان بگیرید.', '/parent/link', 'اتصال فرزند', has('parent_links', { parentId: id })),
          step('childCoach', 'اتصال فرزند به مربی', 'پیشرفت و حضور پس از آن دیده می‌شود.', '/parent', 'خانه', async () => has('coach_links', { studentId: { $in: await children() }, status: 'active' })()),
          step('tuition', 'اولین پرداخت شهریه', 'شهریه را از کیف پول یا درگاه بپردازید.', '/parent/payments', 'پرداخت‌ها', has('tuition_payments', { payerId: id, status: 'paid' })),
          step('message', 'پیام به مربی', 'سؤال‌هایتان را مستقیم بپرسید.', '/parent/messages', 'پیام‌ها', has('messages', { senderId: id })),
        ];
      case 'club_manager':
        return [
          step('coaches', 'دعوت مربی', 'مربیان را با کد مربی دعوت کنید.', '/club/coaches', 'مربیان', has('sportclubs', { managerId: id, $or: [{ 'coachIds.0': { $exists: true } }, { 'pendingCoachIds.0': { $exists: true } }] })),
          step('space', 'ثبت فضای تمرینی', 'فضای خالی باشگاه را برای رزرو عرضه کنید.', '/club/spaces', 'فضاها', has('spaces', { ownerId: id })),
          step('booking', 'اولین رزرو', 'با پیشنهاد تخفیفی ساعت‌های خلوت را پر کنید.', '/club/offers', 'پیشنهادها', has('bookings', { ownerId: id, paymentStatus: 'paid' })),
          step('competition', 'برگزاری مسابقه', 'یک پیش‌نویس بسازید و برای تأیید بفرستید.', '/club/competitions', 'مسابقات من', has('competitions', { ownerId: id })),
        ];
      case 'seller':
        return [
          step('store', 'تکمیل معرفی فروشگاه', 'توضیح و تصویر، اعتماد خریدار را بالا می‌برد.', '/seller/store', 'فروشگاه من', has('stores', { ownerId: id, description: { $nin: [null, ''] } })),
          step('product', 'افزودن اولین محصول', 'محصول با عکس و قیمت ثبت کنید.', '/seller/products', 'محصولات', has('products', { sellerId: id })),
          step('sale', 'اولین فروش', 'سفارش‌ها اینجا می‌آیند.', '/seller/orders', 'سفارش‌ها', has('orders', { 'parts.sellerId': id })),
        ];
    }
  }

  @Get(':role')
  async get(@CurrentUser() user: UserDocument, @Param('role') raw: string): Promise<OnboardingDto> {
    const role = parse(z.enum(OnboardingRoles), raw);
    if (!user.roles.some((r) => r.role === role && r.status === 'approved')) throw new AppException('FORBIDDEN', 'این نقش را ندارید.', 403);
    const steps = await Promise.all(this.steps(role, user._id).map(async ({ check, ...s }) => ({ ...s, done: await check() })));
    return { steps };
  }
}

@Module({ controllers: [OnboardingController] })
export class OnboardingModule {}
