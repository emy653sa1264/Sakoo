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

const SENSITIVE = [
  'password', 'otp', 'token', 'secret', 'nationalid', 'national_id', 'authorization', 'cookie',
  'nationalcode', 'pwd', 'passwd', 'cvv', 'jwt', 'apikey', 'api_key', 'sessionid',
];
const MAX_META_BYTES = 8 * 1024;
const MAX_PAGE_SIZE = 100;
const MAX_PAGE = 1_000_000;
const MAX_DEPTH = 6;
const MAX_KEYS = 50;
const MAX_NODES = 2000;
const MAX_STR = 128;
const WRITE_TIMEOUT_MS = 2000;
const TARGET_ID_RE = /^[\w:.-]{1,64}$/;

class AuditTimeoutError extends Error {}

function isSensitiveKey(k: string): boolean {
  const l = k.toLowerCase();
  const segments = k
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d)|(\d)([a-zA-Z])/g, (_m, a, b, c, d) => `${a ?? c} ${b ?? d}`).toLowerCase().split(/[^a-z0-9]+/);
  return segments.includes('pin') || SENSITIVE.some((s) => l.includes(s));
}

function redact(v: unknown, depth: number, path: WeakSet<object>, budget: { n: number }): unknown {
  if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  if (v === undefined) return undefined;
  if (typeof v === 'bigint') return v.toString();
  if (typeof v !== 'object') return `[${typeof v === 'function' ? 'Function' : 'Symbol'}]`;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '[InvalidDate]' : v.toISOString();
  if ((v as { _bsontype?: unknown })._bsontype === 'ObjectId') return String(v);
  if (v instanceof Uint8Array) return '[Buffer]';
  if (v instanceof Map) return '[Map]';
  if (v instanceof Set) return '[Set]';
  if (v instanceof Error) return '[Error]';
  if (path.has(v)) return '[Circular]';
  if (depth >= MAX_DEPTH || --budget.n < 0) return '[Truncated]';
  const isArr = Array.isArray(v);
  if (!isArr) {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return '[Object]';
  }
  path.add(v);
  try {
    if (isArr) {
      const out: unknown[] = (v as unknown[]).slice(0, MAX_KEYS).map((x) => redact(x, depth + 1, path, budget));
      if ((v as unknown[]).length > MAX_KEYS) out.push('[Truncated]');
      return out;
    }
    const out: Record<string, unknown> = {};
    const entries = Object.entries(v);
    for (const [k, val] of entries.slice(0, MAX_KEYS)) {
      const r = typeof val === 'boolean' ? val : isSensitiveKey(k) ? '[REDACTED]' : redact(val, depth + 1, path, budget);
      Object.defineProperty(out, k, { value: r, enumerable: true, writable: true, configurable: true });
    }
    if (entries.length > MAX_KEYS) out['__truncated'] = true;
    return out;
  } finally {
    path.delete(v);
  }
}

function sanitizeMeta(meta: Record<string, unknown>): Record<string, unknown> {
  try {
    const clean = redact(meta, 0, new WeakSet(), { n: MAX_NODES }) as Record<string, unknown>;
    if (Buffer.byteLength(JSON.stringify(clean)) > MAX_META_BYTES) return { truncated: true };
    return clean;
  } catch {
    return { truncated: true };
  }
}

function safeTargetId(v: unknown): string | null {
  if (v === null) return null;
  try {
    const t = String(v);
    return TARGET_ID_RE.test(t) ? t : '[invalid]';
  } catch {
    return '[invalid]';
  }
}

const cap = (v: string): string => (v.length > MAX_STR ? v.slice(0, MAX_STR) : v);
const capOrNull = (v: string | null): string | null => (typeof v === 'string' ? cap(v) : null);

const isStr = (v: unknown): v is string => typeof v === 'string' && v.length <= MAX_STR;
const clampInt = (v: unknown, min: number, max: number, dflt: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(Math.trunc(v), min), max) : dflt;

/** Append-only audit trail: deliberately exposes no update/delete. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@InjectModel(AuditLog.name) private readonly model: Model<AuditLog>) {}

  /** `action` must be a constant like `user.suspend`, never user-supplied text. */
  async record(entry: AuditEntry): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    try {
      const doc = {
        actorId: capOrNull(entry.actorId),
        actorRole: capOrNull(entry.actorRole),
        action: cap(String(entry.action)),
        targetType: cap(String(entry.targetType)),
        targetId: safeTargetId(entry.targetId),
        ...(entry.meta ? { meta: sanitizeMeta(entry.meta) } : {}),
        ...(entry.ip !== undefined ? { ip: cap(String(entry.ip)) } : {}),
      };
      const write = Promise.resolve(this.model.create(doc));
      write.catch(() => undefined); // a late rejection after the timeout must not be unhandled
      const timeout = new Promise<never>((_, rej) => {
        timer = setTimeout(() => rej(new AuditTimeoutError()), WRITE_TIMEOUT_MS);
      });
      await Promise.race([write, timeout]);
    } catch (e) {
      this.logger.error(`audit write failed: ${e instanceof Error ? e.constructor.name : 'UnknownError'}`);
    } finally {
      clearTimeout(timer);
    }
  }

  async list(
    filter: { actorId?: unknown; targetType?: unknown; targetId?: unknown; action?: unknown; from?: unknown; to?: unknown },
    page: { page: number; pageSize: number },
  ): Promise<(AuditLog & { _id: unknown })[]> {
    const f = (filter ?? {}) as Record<string, unknown>;
    const q: Record<string, unknown> = {};
    for (const k of ['actorId', 'targetType', 'targetId', 'action']) if (isStr(f[k])) q[k] = f[k];
    const range: Record<string, Date> = {};
    if (f.from instanceof Date && !Number.isNaN(f.from.getTime())) range.$gte = f.from;
    if (f.to instanceof Date && !Number.isNaN(f.to.getTime())) range.$lte = f.to;
    if (Object.keys(range).length) q.createdAt = range;
    const size = clampInt(page?.pageSize, 1, MAX_PAGE_SIZE, 20);
    const n = clampInt(page?.page, 1, MAX_PAGE, 1);
    return this.model.find(q).sort({ createdAt: -1, _id: -1 }).skip((n - 1) * size).limit(size).lean() as never;
  }
}
