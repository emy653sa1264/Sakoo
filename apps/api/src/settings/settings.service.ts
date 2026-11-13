import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { ZodError } from 'zod';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/errors';
import { guardedRead } from '../users/users.service';
import { DEFAULTS } from './defaults';
import { Setting } from './setting.schema';
import {
  READ_ONLY_KEYS, SETTING_KEYS, SETTING_SCHEMAS, isSettingKey, type SettingKey, type SettingValue, type SettingValueMap,
} from './setting-schemas';

export const SETTINGS_CACHE_TTL_MS = 30_000;

export interface SettingsActor {
  id: string;
  role: string;
}

/** Issue paths only (prefixed with `value`), deduplicated: never the submitted data or zod's messages. */
export function issueFields(err: ZodError): string[] {
  return [...new Set(err.issues.map((i) => ['value', ...i.path.map(String)].join('.')))];
}

/**
 * Typed settings with defaults.
 * Cache: 30 s per process. `set` invalidates the writing process immediately; another process (second API instance)
 * may serve the previous value for up to 30 s. Acceptable for these non-financial settings.
 */
@Injectable()
export class SettingsService {
  private readonly logger = new Logger(SettingsService.name);
  private readonly cache = new Map<SettingKey, { value: unknown; expires: number }>();
  private readonly generation = new Map<SettingKey, number>();

  constructor(
    @InjectModel(Setting.name) private readonly model: Model<Setting>,
    private readonly audit: AuditService,
  ) {}

  /** Clock; replaced by unit tests. */
  now: () => number = Date.now;

  /** Validated stored value, else the default. A stored value that fails validation is ignored (fail-safe). */
  async get<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
    if (READ_ONLY_KEYS.includes(key)) return structuredClone(DEFAULTS[key]) as SettingValue<K>;
    const hit = this.cache.get(key);
    if (hit && hit.expires > this.now()) return structuredClone(hit.value) as SettingValue<K>;

    const gen = this.generation.get(key) ?? 0;
    const doc = await guardedRead(this.model.findOne({ key }).lean<{ value?: unknown }>().exec());
    let value: SettingValue<K> = structuredClone(DEFAULTS[key]) as SettingValue<K>;
    if (doc) {
      const parsed = SETTING_SCHEMAS[key].safeParse(doc.value);
      if (parsed.success) value = parsed.data as SettingValue<K>;
      else this.logger.warn(`stored setting "${key}" failed validation (ZodError); using the default`);
    }
    if ((this.generation.get(key) ?? 0) === gen) this.cache.set(key, { value, expires: this.now() + SETTINGS_CACHE_TTL_MS });
    return structuredClone(value);
  }

  /** Validates, upserts (last write wins), audits the key only, returns the normalised value. */
  async set<K extends SettingKey>(key: K, input: unknown, actor: SettingsActor): Promise<SettingValue<K>> {
    if (!isSettingKey(key)) throw new AppError('SETTING_NOT_FOUND', 404);
    if (READ_ONLY_KEYS.includes(key)) throw new AppError('SETTING_READ_ONLY', 403);
    const parsed = SETTING_SCHEMAS[key].safeParse(input);
    if (!parsed.success) throw new AppError('VALIDATION_FAILED', 400, { fields: issueFields(parsed.error) });
    const value = parsed.data as SettingValue<K>;

    const bump = () => {
      this.generation.set(key, (this.generation.get(key) ?? 0) + 1);
      this.cache.delete(key);
    };
    bump();
    try {
      await this.upsert(key, value, actor.id);
    } finally {
      bump();
    }
    await this.audit.record({
      actorId: actor.id, actorRole: actor.role, action: 'settings.update', targetType: 'setting', targetId: key, meta: { key },
    });
    return structuredClone(value);
  }

  private async upsert(key: SettingKey, value: unknown, actorId: string): Promise<void> {
    const run = () =>
      guardedRead(this.model.updateOne({ key }, { $set: { value, updatedBy: actorId, updatedAt: new Date() } }, { upsert: true }).exec());
    try {
      await run();
    } catch (e) {
      if ((e as { code?: number })?.code !== 11000) throw e;
      await run(); // two first-time upserts raced on the unique key: the second now updates
    }
  }

  async getAll(): Promise<SettingValueMap> {
    const out: Record<string, unknown> = {};
    for (const k of SETTING_KEYS) out[k] = await this.get(k);
    return out as unknown as SettingValueMap;
  }

  getDocumentLimits() { return this.get('documents.limits'); }
  getOtpLimits() { return this.get('otp.limits'); }
  getSmsLimits() { return this.get('sms.limits'); }
  getSmsTemplates() { return this.get('sms.templates'); }
  getContactInfo() { return this.get('contact.info'); }
  getVersionPolicy() { return this.get('app.versionPolicy'); }
}
