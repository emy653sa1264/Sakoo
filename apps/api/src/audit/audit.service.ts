import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AuditLog } from './audit-log.schema';

export interface AuditEntry {
  actorId: string | null;
  actorRole: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  meta?: Record<string, unknown>;
  ip?: string;
}

const SENSITIVE = ['password', 'otp', 'token', 'secret', 'nationalid', 'national_id', 'authorization', 'cookie'];
const MAX_META_BYTES = 8 * 1024;
const MAX_PAGE_SIZE = 100;

function redact(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(redact);
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    return Object.fromEntries(
      Object.entries(v).map(([k, val]) => [
        k,
        SENSITIVE.some((s) => k.toLowerCase().includes(s)) ? '[REDACTED]' : redact(val),
      ]),
    );
  }
  return v;
}

function sanitizeMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const clean = redact(meta) as Record<string, unknown>;
  try {
    if (Buffer.byteLength(JSON.stringify(clean)) > MAX_META_BYTES) return { truncated: true };
  } catch {
    return { truncated: true };
  }
  return clean;
}

/** Append-only audit trail: deliberately exposes no update/delete. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@InjectModel(AuditLog.name) private readonly model: Model<AuditLog>) {}

  async record(entry: AuditEntry): Promise<void> {
    try {
      await this.model.create({ ...entry, ...(entry.meta ? { meta: sanitizeMeta(entry.meta) } : {}) });
    } catch (e) {
      this.logger.error(`audit write failed: ${e instanceof Error ? e.constructor.name : 'UnknownError'}`);
    }
  }

  async list(
    filter: { actorId?: string; targetType?: string; targetId?: string; action?: string },
    page: { page: number; pageSize: number },
  ): Promise<(AuditLog & { _id: unknown })[]> {
    const size = Math.min(Math.max(Math.trunc(page.pageSize) || 1, 1), MAX_PAGE_SIZE);
    const n = Math.max(Math.trunc(page.page) || 1, 1);
    const q = Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== undefined));
    return this.model.find(q).sort({ createdAt: -1 }).skip((n - 1) * size).limit(size).lean() as never;
  }
}
