import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { AuditLog } from './audit.schema.js';

export interface AuditEntry {
  actorId: string | null;
  actorRole: string;
  action: string;
  entity: string;
  entityId: string;
  changes?: Record<string, { before: unknown; after: unknown }>;
}

@Injectable()
export class AuditService {
  constructor(@InjectModel(AuditLog.name) private readonly logs: Model<AuditLog>) {}

  async record(e: AuditEntry): Promise<void> {
    await this.logs.create({
      actorId: e.actorId && isValidObjectId(e.actorId) ? new Types.ObjectId(e.actorId) : null,
      actorRole: e.actorRole,
      action: e.action,
      entity: e.entity,
      entityId: e.entityId,
      changes: e.changes ?? {},
    });
  }

  async list(q: { entity?: string; actorId?: string; limit?: number }) {
    const filter: Record<string, unknown> = {};
    if (q.entity) filter.entity = q.entity;
    if (q.actorId) filter.actorId = isValidObjectId(q.actorId) ? new Types.ObjectId(q.actorId) : null;
    const limit = Math.min(Math.max(Math.trunc(q.limit ?? 50) || 50, 1), 200);
    const rows = await this.logs.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit).lean();
    return rows.map((r) => ({
      id: String(r._id),
      actorId: r.actorId ? String(r.actorId) : null,
      actorRole: r.actorRole,
      action: r.action,
      entity: r.entity,
      entityId: r.entityId,
      changes: r.changes,
      createdAt: r.createdAt,
    }));
  }
}
