import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import type { ApplicantRole } from '@seko/shared';
import { Application } from '../registrations/application.schema.js';
import { User } from '../users/user.schema.js';
import { AppException } from '../common/errors.js';
import { CoachLink } from './training.schemas.js';

export type Id = string | Types.ObjectId;
export const oid = (id: Id) => new Types.ObjectId(String(id));

export interface Person {
  id: string;
  name: string;
  photoFileId?: string;
}

export const studentNotFound = () => new AppException('STUDENT_NOT_FOUND', 'هنرجو یافت نشد.', 404);

/**
 * Coach ↔ student relationship. A student may have several coaches: one `coach_links` row per pair, and only
 * `active` rows count (an `invited` row waits for the student and grants the coach nothing).
 */
@Injectable()
export class RosterService {
  constructor(
    @InjectModel(Application.name) private readonly applications: Model<Application>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(CoachLink.name) private readonly links: Model<CoachLink>,
  ) {}

  /** The coach's active students, oldest link first. */
  async studentIdsOf(coachId: Id): Promise<Types.ObjectId[]> {
    const links = await this.links.find({ coachId: oid(coachId), status: 'active' }, { studentId: 1 }).sort({ createdAt: 1, _id: 1 }).lean();
    return links.map((l) => l.studentId);
  }

  /** The student's active coaches, oldest link first (the first is the one shown where a single coach fits). */
  async coachesOf(studentId: Id): Promise<Types.ObjectId[]> {
    const links = await this.links.find({ studentId: oid(studentId), status: 'active' }, { coachId: 1 }).sort({ createdAt: 1, _id: 1 }).lean();
    return links.map((l) => l.coachId);
  }

  /** Throws 404 unless `studentId` is an active student of `coachId`. */
  async assertStudentOf(coachId: Id, studentId: string): Promise<Types.ObjectId> {
    if (!isValidObjectId(studentId)) throw studentNotFound();
    if (!(await this.links.exists({ coachId: oid(coachId), studentId: oid(studentId), status: 'active' }))) throw studentNotFound();
    return oid(studentId);
  }

  async assertStudentsOf(coachId: Id, studentIds: string[]): Promise<Types.ObjectId[]> {
    if (!studentIds.every(isValidObjectId)) throw studentNotFound();
    const mine = new Set((await this.studentIdsOf(coachId)).map(String));
    if (!studentIds.every((s) => mine.has(s))) throw studentNotFound();
    return studentIds.map(oid);
  }

  /** Display names (from the approved application of `role`, falling back to the user record). */
  async people(ids: Id[], role: ApplicantRole): Promise<Map<string, Person>> {
    const list = [...new Set(ids.map(String))].map(oid);
    const [apps, users] = await Promise.all([
      this.applications.find({ role, status: 'approved', userId: { $in: list } }, { userId: 1, searchName: 1, data: 1, decidedAt: 1 }).lean(),
      this.users.find({ _id: { $in: list } }, { firstName: 1, lastName: 1 }).lean(),
    ]);
    const out = new Map<string, Person>();
    for (const u of users) {
      out.set(String(u._id), { id: String(u._id), name: [u.firstName, u.lastName].filter(Boolean).join(' ') });
    }
    for (const a of apps) {
      const d = a.data as { photoFileId?: string };
      out.set(String(a.userId), { id: String(a.userId), name: a.searchName, ...(d.photoFileId ? { photoFileId: d.photoFileId } : {}) });
    }
    return out;
  }

  async person(id: Id, role: ApplicantRole): Promise<Person> {
    return (await this.people([id], role)).get(String(id)) ?? { id: String(id), name: '' };
  }

  async coachCode(coachId: Id): Promise<string | undefined> {
    const u = await this.users.findById(coachId, { roles: 1 }).lean();
    return u?.roles.find((r) => r.role === 'coach' && r.status === 'approved')?.coachCode;
  }
}
