import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import type { ApplicantRole } from '@seko/shared';
import { Application } from '../registrations/application.schema.js';
import { User } from '../users/user.schema.js';
import { AppException } from '../common/errors.js';

export type Id = string | Types.ObjectId;
export const oid = (id: Id) => new Types.ObjectId(String(id));

export interface Person {
  id: string;
  name: string;
  photoFileId?: string;
}

export const studentNotFound = () => new AppException('STUDENT_NOT_FOUND', 'هنرجو یافت نشد.', 404);

/**
 * Coach ↔ student relationship. A coach's students are the approved student applications that
 * registered with the coach's code (application `data.coachUserId`).
 */
@Injectable()
export class RosterService {
  constructor(
    @InjectModel(Application.name) private readonly applications: Model<Application>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  async studentIdsOf(coachId: Id): Promise<Types.ObjectId[]> {
    const apps = await this.applications
      .find({ role: 'student', status: 'approved', 'data.coachUserId': oid(coachId) }, { userId: 1 })
      .lean();
    return apps.map((a) => a.userId);
  }

  /** The approved student's coach, or null. */
  async coachOf(studentId: Id): Promise<Types.ObjectId | null> {
    const app = await this.applications.findOne({ role: 'student', status: 'approved', userId: oid(studentId) }, { data: 1 }).lean();
    const c = (app?.data as { coachUserId?: unknown } | undefined)?.coachUserId;
    return c ? oid(c as Id) : null;
  }

  /** Throws 404 unless `studentId` is an approved student of `coachId`. */
  async assertStudentOf(coachId: Id, studentId: string): Promise<Types.ObjectId> {
    if (!isValidObjectId(studentId)) throw studentNotFound();
    const coach = await this.coachOf(studentId);
    if (!coach || !coach.equals(oid(coachId))) throw studentNotFound();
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
