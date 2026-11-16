import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { skillName as catalogName, toPersianDigits, type ProgressInput } from '@seko/shared';
import { ParentLink, SkillProgress } from './training.schemas.js';
import { RosterService, type Id, oid } from './roster.service.js';
import { BadgesService } from './badges.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { AppException } from '../common/errors.js';

type ProgressLean = SkillProgress & { _id: unknown };

export function progressDto(p: ProgressLean) {
  return {
    skillKey: p.skillKey,
    skillName: p.skillName,
    value: p.value,
    updatedAt: p.updatedAt,
    history: [...p.history].reverse().map((h) => ({ value: h.value, delta: h.delta, note: h.note, at: h.at })),
  };
}

@Injectable()
export class ProgressService {
  constructor(
    @InjectModel(SkillProgress.name) private readonly progress: Model<SkillProgress>,
    @InjectModel(ParentLink.name) private readonly parentLinks: Model<ParentLink>,
    private readonly roster: RosterService,
    private readonly badges: BadgesService,
    private readonly notifications: NotificationsService,
  ) {}

  async record(coachId: Id, studentId: string, input: ProgressInput) {
    const sid = await this.roster.assertStudentOf(coachId, studentId);
    const name = catalogName(input.skillKey) ?? input.skillName!;
    let saved: ProgressLean | null = null;
    let previous = 0;
    // Optimistic update on the previous value so concurrent writes still produce exact deltas.
    for (let attempt = 0; attempt < 5 && !saved; attempt++) {
      const current = await this.progress.findOne({ studentId: sid, skillKey: input.skillKey }).lean();
      previous = current?.value ?? 0;
      const entry = { value: input.value, delta: input.value - previous, at: new Date(), by: oid(coachId), ...(input.note ? { note: input.note } : {}) };
      try {
        saved = await this.progress
          .findOneAndUpdate(
            current ? { _id: current._id, value: current.value } : { studentId: sid, skillKey: input.skillKey },
            { $set: { value: input.value, skillName: name, coachId: oid(coachId) }, $push: { history: entry } },
            { upsert: !current, returnDocument: 'after' },
          )
          .lean();
      } catch (e: any) {
        if (e?.code !== 11000) throw e;
      }
    }
    if (!saved) throw new AppException('CONFLICT', 'ثبت همزمان انجام شد. دوباره تلاش کنید.', 409);

    const delta = input.value - previous;
    const parents = (await this.parentLinks.find({ studentId: sid }, { parentId: 1 }).lean()).map((l) => l.parentId);
    this.notifications.notifyQuietly([sid, ...parents], {
      type: 'progress_updated',
      title: 'پیشرفت مهارت ثبت شد',
      body: `${name}: ${toPersianDigits(input.value)}٪ (${delta >= 0 ? '+' : '−'}${toPersianDigits(Math.abs(delta))}٪)`,
      link: '/student/progress',
      data: { studentId: String(sid), skillKey: input.skillKey, value: input.value },
    });

    let badge = null;
    if (input.value === 100) {
      const r = await this.badges.award(sid, { kind: 'skill', key: `skill:${input.skillKey}`, title: name, awardedBy: coachId });
      badge = r.created ? r.badge : null;
    }
    return { skill: { ...progressDto(saved), previous, delta }, badge };
  }

  async listFor(studentId: Id) {
    const list = await this.progress.find({ studentId: oid(studentId) }).sort({ updatedAt: -1 }).lean();
    return list.map(progressDto);
  }

  async listForCoach(coachId: Id, studentId: string) {
    return this.listFor(await this.roster.assertStudentOf(coachId, studentId));
  }

  async one(studentId: Id, skillKey: string) {
    const p = await this.progress.findOne({ studentId: oid(studentId), skillKey }).lean();
    if (!p) throw new AppException('SKILL_NOT_FOUND', 'برای این مهارت پیشرفتی ثبت نشده است.', 404);
    return progressDto(p);
  }

  async awardManual(coachId: Id, studentId: string, input: { title: string; key?: string }) {
    const sid = await this.roster.assertStudentOf(coachId, studentId);
    const key = `manual:${input.key ?? randomUUID().slice(0, 8)}`;
    const r = await this.badges.award(sid, { kind: 'manual', key, title: input.title, awardedBy: coachId });
    if (!r.created) throw new AppException('BADGE_EXISTS', 'این نشان قبلاً صادر شده است.', 409);
    return r.badge;
  }
}
