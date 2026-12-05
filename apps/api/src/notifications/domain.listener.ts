import { Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { OnEvent } from '@nestjs/event-emitter';
import { type Connection, Types } from 'mongoose';
import { OrderStatusLabels, toPersianDigits } from '@seko/shared';
import { NotificationsService } from './notifications.service.js';
import {
  DomainEvents,
  type CoachInvitedEvent,
  type CoachLinkChangedEvent,
  type OrderPartChangedEvent,
  type OrderStatusChangedEvent,
  type SellerOrderPaidEvent,
  type WithdrawalDecidedEvent,
} from './domain-events.js';
import { ClubEvents, type ClubAppealEvent, type ClubMembershipStatusChangedEvent } from '../pro-clubs/membership.schema.js';

const faGrouped = (n: number) => toPersianDigits(n.toLocaleString('en-US')).replace(/,/g, '٬');

/**
 * In-app notifications for clubs, certificates, withdrawals, shop orders and sport-club invites.
 * Reads club titles straight from their collections so this module does not depend on the feature modules.
 * Links are role-neutral web paths; the web maps them to the viewer's area.
 */
@Injectable()
export class DomainNotificationsListener {
  private readonly log = new Logger(DomainNotificationsListener.name);

  constructor(
    private readonly notifications: NotificationsService,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  private async safely(what: string, fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (e) {
      this.log.error(`${what} notification failed: ${e}`);
    }
  }

  @OnEvent(ClubEvents.MembershipStatusChanged, { async: true })
  onMembership(e: ClubMembershipStatusChangedEvent) {
    return this.safely('club membership', async () => {
      const club = await this.connection.collection('proclubs').findOne({ _id: new Types.ObjectId(e.clubId) }, { projection: { title: 1, slug: 1 } });
      if (!club) return;
      const data = { membershipId: e.membershipId, clubSlug: club.slug, status: e.status };
      const link = `/clubs/${club.slug}`;
      const member = (title: string, body: string) =>
        this.notifications.notify(e.userId, { type: 'club_membership_status', title, body, link, data });
      if (e.status === 'video_pending') {
        return member(`پرداخت عضویت ${club.title} تأیید شد`, 'اکنون ویدیوی خود را بارگذاری کنید.');
      }
      if (e.status === 'under_review') {
        const admins = await this.connection
          .collection('users')
          .find({ roles: { $elemMatch: { role: 'super_admin', status: 'approved' } } }, { projection: { _id: 1 } })
          .toArray();
        return this.notifications.notifyMany(
          admins.map((a) => a._id),
          {
            type: 'club_video_submitted',
            title: `ویدیوی جدید برای داوری — ${club.title}`,
            link: `/admin/clubs?membership=${e.membershipId}`,
            data: { membershipId: e.membershipId, clubSlug: club.slug },
          },
        );
      }
      if (e.status === 'approved' || e.status === 'rejected' || e.status === 'correction_required') {
        const feedback = (await this.membership(e.membershipId))?.review?.feedback;
        const titles = {
          approved: `ویدیوی شما در ${club.title} تأیید شد`,
          rejected: `درخواست شما در ${club.title} رد شد`,
          correction_required: `ویدیوی ${club.title} نیاز به اصلاح دارد`,
        } as const;
        const fallback = {
          approved: 'گواهی شما به‌زودی صادر می‌شود.',
          rejected: 'اگر با نتیجه موافق نیستید، می‌توانید «ثبت اعتراض» کنید.',
          correction_required: 'ویدیوی اصلاح‌شده را بارگذاری کنید.',
        } as const;
        return member(titles[e.status], feedback ? `نظر داور: ${feedback}` : fallback[e.status]);
      }
    });
  }

  private membership(id: string) {
    return this.connection
      .collection<{ review?: { feedback?: string } }>('clubmemberships')
      .findOne({ _id: new Types.ObjectId(id) } as never, { projection: { review: 1 } });
  }

  private clubOf(clubId: string) {
    return this.connection.collection('proclubs').findOne({ _id: new Types.ObjectId(clubId) }, { projection: { title: 1, slug: 1 } });
  }

  /** A student filed an appeal: every admin is told. */
  @OnEvent(ClubEvents.AppealFiled, { async: true })
  onAppealFiled(e: ClubAppealEvent) {
    return this.safely('club appeal filed', async () => {
      const club = await this.clubOf(e.clubId);
      if (!club) return;
      const admins = await this.connection
        .collection('users')
        .find({ roles: { $elemMatch: { role: 'super_admin', status: 'approved' } } }, { projection: { _id: 1 } })
        .toArray();
      return this.notifications.notifyMany(
        admins.map((a) => a._id),
        {
          type: 'club_appeal_filed',
          title: `اعتراض جدید به نتیجهٔ داوری — ${club.title}`,
          link: `/admin/clubs/${e.membershipId}`,
          data: { membershipId: e.membershipId, clubSlug: club.slug },
        },
      );
    });
  }

  /** The admin decided an appeal: the student is told the result. */
  @OnEvent(ClubEvents.AppealDecided, { async: true })
  onAppealDecided(e: ClubAppealEvent) {
    return this.safely('club appeal decided', async () => {
      const club = await this.clubOf(e.clubId);
      if (!club) return;
      const upheld = e.decision === 'upheld';
      return this.notifications.notify(e.userId, {
        type: 'club_appeal_decided',
        title: upheld ? `اعتراض شما در ${club.title} پذیرفته شد` : `اعتراض شما در ${club.title} رد شد`,
        body: upheld
          ? `ویدیوی شما تأیید شد و گواهی به‌زودی صادر می‌شود.${e.note ? ` توضیح مدیر: ${e.note}` : ''}`
          : `دلیل: ${e.note ?? ''} — یک بار دیگر می‌توانید ویدیوی جدید بارگذاری کنید.`,
        link: `/clubs/${club.slug}`,
        data: { membershipId: e.membershipId, clubSlug: club.slug, decision: e.decision },
      });
    });
  }

  @OnEvent(ClubEvents.CertificateIssued, { async: true })
  onCertificate(e: { code: string; userId: string; membershipId: string }) {
    return this.safely('certificate', () =>
      this.notifications.notify(e.userId, {
        type: 'club_certificate_issued',
        title: 'گواهی شما صادر شد',
        body: `شمارهٔ گواهی: ${e.code}`,
        link: `/certificates/${e.code}`,
        data: { code: e.code, membershipId: e.membershipId },
      }),
    );
  }

  @OnEvent(DomainEvents.WithdrawalDecided, { async: true })
  onWithdrawal(e: WithdrawalDecidedEvent) {
    return this.safely('withdrawal', () =>
      this.notifications.notify(e.userId, {
        type: 'withdrawal_decided',
        title: e.status === 'approved' ? 'درخواست برداشت شما پرداخت شد' : 'درخواست برداشت شما رد شد',
        body:
          e.status === 'approved'
            ? `مبلغ ${faGrouped(e.amount)} تومان به حساب شما واریز شد.`
            : `مبلغ ${faGrouped(e.amount)} تومان به کیف پول برگشت.${e.note ? ` دلیل: ${e.note}` : ''}`,
        link: '/wallet',
        data: { withdrawalId: e.withdrawalId, status: e.status, amount: e.amount },
      }),
    );
  }

  @OnEvent(DomainEvents.OrderStatusChanged, { async: true })
  onOrder(e: OrderStatusChangedEvent) {
    if (e.quiet) return;
    return this.safely('order', () =>
      this.notifications.notify(e.userId, {
        type: 'order_status_changed',
        title: `سفارش ${toPersianDigits(e.number)}: ${OrderStatusLabels[e.status]}`,
        link: `/shop/orders/${e.orderId}`,
        data: { orderId: e.orderId, number: e.number, status: e.status },
      }),
    );
  }

  @OnEvent(DomainEvents.SellerOrderPaid, { async: true })
  onSellerOrderPaid(e: SellerOrderPaidEvent) {
    return this.safely('seller order', () =>
      this.notifications.notify(e.sellerId, {
        type: 'seller_order_paid',
        title: `سفارش جدید ${toPersianDigits(e.number)}`,
        body: `سفارشی به مبلغ ${faGrouped(e.subtotal)} تومان از فروشگاه شما پرداخت شد؛ آن را آماده و ارسال کنید.`,
        link: '/seller/orders',
        data: { orderId: e.orderId, number: e.number },
      }),
    );
  }

  @OnEvent(DomainEvents.OrderPartChanged, { async: true })
  onOrderPart(e: OrderPartChangedEvent) {
    return this.safely('order part', () =>
      this.notifications.notify(e.userId, {
        type: e.status === 'shipped' ? 'order_part_shipped' : 'order_part_cancelled',
        title:
          e.status === 'shipped'
            ? `سفارش ${toPersianDigits(e.number)}: مرسولهٔ «${e.storeName}» ارسال شد`
            : `سفارش ${toPersianDigits(e.number)}: بخش «${e.storeName}» لغو شد`,
        body:
          e.status === 'shipped'
            ? e.trackingCode
              ? `کد رهگیری: ${toPersianDigits(e.trackingCode)}`
              : undefined
            : `مبلغ این بخش به کیف پول شما برگشت.${e.reason ? ` دلیل: ${e.reason}` : ''}`,
        link: `/shop/orders/${e.orderId}`,
        data: { orderId: e.orderId, number: e.number, status: e.status },
      }),
    );
  }

  @OnEvent(DomainEvents.CoachInvited, { async: true })
  onInvite(e: CoachInvitedEvent) {
    return this.safely('club invite', () =>
      this.notifications.notify(e.coachId, {
        type: 'club_invite',
        title: 'دعوت به همکاری با باشگاه',
        body: `${e.clubName} شما را به جمع مربیان خود دعوت کرده است.`,
        link: '/coach/club-invites',
        data: { clubId: e.clubId },
      }),
    );
  }

  @OnEvent(DomainEvents.CoachLinkChanged, { async: true })
  onCoachLink(e: CoachLinkChangedEvent) {
    return this.safely('coach link', () => {
      if (e.kind === 'coach_invited_student') {
        return this.notifications.notify(e.studentId, {
          type: 'coach_invited_student',
          title: 'دعوت مربی',
          body: `${e.coachName} شما را به جمع شاگردان خود دعوت کرده است.`,
          link: '/student/coaches',
          data: { coachId: e.coachId },
        });
      }
      return this.notifications.notify(e.coachId, {
        type: e.kind,
        title: e.kind === 'student_added_coach' ? 'شاگرد جدید' : 'دعوت شما پذیرفته شد',
        body:
          e.kind === 'student_added_coach'
            ? `${e.studentName} شما را به‌عنوان مربی خود اضافه کرد.`
            : `${e.studentName} دعوت شما را پذیرفت و اکنون در شاگردان شماست.`,
        link: `/coach/students/${e.studentId}`,
        data: { studentId: e.studentId },
      });
    });
  }
}
