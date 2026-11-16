import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { OnEvent } from '@nestjs/event-emitter';
import type { Model } from 'mongoose';
import { RoleLabels } from '@seko/shared';
import { Application, ApplicationEvents, type ApplicationStatusChangedEvent } from '../registrations/application.schema.js';
import { NotificationsService } from './notifications.service.js';

/** Turns registration workflow events into in-app notifications. */
@Injectable()
export class NotificationsListener {
  private readonly log = new Logger(NotificationsListener.name);

  constructor(
    private readonly notifications: NotificationsService,
    @InjectModel(Application.name) private readonly applications: Model<Application>,
  ) {}

  @OnEvent(ApplicationEvents.StatusChanged, { async: true })
  async onStatusChanged(e: ApplicationStatusChangedEvent) {
    try {
      await this.handle(e);
    } catch (err) {
      this.log.error(`registration notification failed: ${err}`);
    }
  }

  private async handle(e: ApplicationStatusChangedEvent) {
    const roleLabel = RoleLabels[e.role];
    const data = { applicationId: e.applicationId, role: e.role };
    if (e.status === 'approved') {
      return this.notifications.notify(e.userId, {
        type: 'registration_approved',
        title: 'ثبت‌نام شما تأیید شد',
        body: `نقش «${roleLabel}» برای حساب شما فعال شد.`,
        link: '/app',
        data,
      });
    }
    const app = await this.applications.findById(e.applicationId).lean();
    if (!app) return;
    if (e.status === 'rejected') {
      return this.notifications.notify(e.userId, {
        type: 'registration_rejected',
        title: 'درخواست ثبت‌نام رد شد',
        body: app.adminMessage ? `دلیل: ${app.adminMessage}` : `درخواست «${roleLabel}» شما رد شد.`,
        link: '/register/status',
        data,
      });
    }
    if (e.status === 'correction_required') {
      return this.notifications.notify(e.userId, {
        type: 'registration_correction',
        title: 'اصلاح مدارک لازم است',
        body: app.adminMessage ?? 'لطفاً بخش‌های مشخص‌شده را اصلاح و دوباره ارسال کنید.',
        link: '/register/status',
        data,
      });
    }
    // pending: tell the coach about a new student request (first submission only; a resubmission has decidedAt).
    const coachUserId = (app.data as { coachUserId?: unknown }).coachUserId;
    if (e.role !== 'student' || !coachUserId || app.decidedAt) return;
    return this.notifications.notify(String(coachUserId), {
      type: 'student_request',
      title: 'درخواست عضویت جدید',
      body: `${app.searchName} با کد مربی شما ثبت‌نام کرد.`,
      link: '/coach/students',
      data,
    });
  }
}
