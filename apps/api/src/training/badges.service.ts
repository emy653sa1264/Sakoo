import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Model } from 'mongoose';
import { toPersianDigits } from '@seko/shared';
import { Badge, type BadgeKind, ClassSession, ParentLink } from './training.schemas.js';
import { type Id, oid } from './roster.service.js';
import { DomainEvents, type GameActivityEvent } from '../notifications/domain-events.js';
import { NotificationsService } from '../notifications/notifications.service.js';

/** Attendance milestones (present or late marks) that earn a badge. */
export const ATTENDANCE_MILESTONES = [10, 50, 100];

@Injectable()
export class BadgesService {
  constructor(
    @InjectModel(Badge.name) private readonly badges: Model<Badge>,
    @InjectModel(ClassSession.name) private readonly sessions: Model<ClassSession>,
    @InjectModel(ParentLink.name) private readonly parentLinks: Model<ParentLink>,
    private readonly notifications: NotificationsService,
    private readonly events: EventEmitter2,
  ) {}

  /** Awards a badge once per (student, key). Returns the badge and whether it was newly created. */
  async award(studentId: Id, b: { kind: BadgeKind; key: string; title: string; awardedBy?: Id }) {
    const r = await this.badges
      .updateOne(
      { studentId: oid(studentId), key: b.key },
      {
        $setOnInsert: {
          kind: b.kind,
          title: b.title,
          awardedAt: new Date(),
          ...(b.awardedBy ? { awardedBy: oid(b.awardedBy) } : {}),
        },
      },
      { upsert: true },
      )
      // A concurrent award of the same key loses the upsert race: treat it as already awarded.
      .catch((e: { code?: number }) => {
        if (e?.code === 11000) return { upsertedCount: 0 };
        throw e;
      });
    const created = r.upsertedCount > 0;
    const badge = (await this.badges.findOne({ studentId: oid(studentId), key: b.key }).lean())!;
    if (created) {
      // Badges the game itself gives must not earn points again.
      if (!b.key.startsWith('game:')) this.events.emit(DomainEvents.GameActivity, { userId: String(studentId), kind: 'badge', ref: b.key } satisfies GameActivityEvent);
      const parents = (await this.parentLinks.find({ studentId: oid(studentId) }, { parentId: 1 }).lean()).map((l) => l.parentId);
      await this.notifications.notifyMany([oid(studentId), ...parents], {
        type: 'badge_awarded',
        title: 'نشان دیجیتال جدید',
        body: `نشان «${badge.title}» صادر شد.`,
        link: '/student/badges',
        data: { studentId: String(studentId), key: badge.key },
      });
    }
    return {
      created,
      badge: { id: String(badge._id), key: badge.key, kind: badge.kind, title: badge.title, awardedAt: badge.awardedAt },
    };
  }

  async checkAttendanceMilestones(studentId: Id) {
    const sid = oid(studentId);
    const [row] = await this.sessions.aggregate<{ n: number }>([
      { $match: { 'attendance.studentId': sid } },
      { $unwind: '$attendance' },
      { $match: { 'attendance.studentId': sid, 'attendance.status': { $in: ['present', 'late'] } } },
      { $count: 'n' },
    ]);
    const attended = row?.n ?? 0;
    for (const m of ATTENDANCE_MILESTONES) {
      if (attended >= m) {
        await this.award(sid, { kind: 'milestone', key: `milestone:attendance-${m}`, title: `${toPersianDigits(m)} جلسه حضور` });
      }
    }
  }
}
