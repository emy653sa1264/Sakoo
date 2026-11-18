import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { env } from '../config/env.js';

const isPlainObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** `{ spaces: { holdMinutes: 15 } }` -> `{ 'spaces.holdMinutes': 15 }` (arrays and scalars are leaves). */
export function flattenDefaults(o: Record<string, unknown>, prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (isPlainObject(v) && Object.keys(v).length) Object.assign(out, flattenDefaults(v, `${prefix}${k}.`));
    else out[`${prefix}${k}`] = v;
  }
  return out;
}

export interface IntegrityReport {
  /** Settings keys that were missing in the stored document and got their default. */
  settingsAdded: string[];
  /** Number of collections whose indexes were verified (created when missing). */
  collectionsChecked: number;
}

/**
 * Startup check (idempotent): the `platform` settings document holds the marketplace defaults (`spaces.*`, `features.*`; older keys keep falling back to code defaults on read)
 * (existing values are never overwritten) and every registered model has its indexes. A second run changes nothing.
 * Runs at boot outside tests; tests call `run()` directly.
 */
@Injectable()
export class IntegrityService implements OnApplicationBootstrap {
  private readonly log = new Logger(IntegrityService.name);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onApplicationBootstrap() {
    if (env().NODE_ENV === 'test') return;
    try {
      const r = await this.run();
      if (r.settingsAdded.length) this.log.log(`added missing settings defaults: ${r.settingsAdded.join(', ')}`);
    } catch (e) {
      this.log.error(`integrity check failed: ${e}`); // never block boot: reads fall back to defaults anyway
    }
  }

  async run(): Promise<IntegrityReport> {
    const { DEFAULT_SETTINGS } = await import('./settings.module.js'); // lazy: settings.module imports this file
    const settings = this.connection.collection('settings');
    // Insert-if-absent; a concurrent boot hitting the unique key is fine.
    await settings.updateOne({ key: 'platform' }, { $setOnInsert: { key: 'platform', value: {}, createdAt: new Date(), updatedAt: new Date() } }, { upsert: true }).catch((e: { code?: number }) => {
      if (e.code !== 11000) throw e;
    });
    const settingsAdded: string[] = [];
    for (const [path, value] of Object.entries(flattenDefaults({ spaces: DEFAULT_SETTINGS.spaces, features: DEFAULT_SETTINGS.features }))) {
      const field = `value.${path}`;
      const res = await settings.updateOne({ key: 'platform', [field]: { $exists: false } }, { $set: { [field]: value } });
      if (res.modifiedCount) settingsAdded.push(path);
    }
    let collectionsChecked = 0;
    for (const name of this.connection.modelNames()) {
      await this.connection.model(name).createIndexes();
      collectionsChecked++;
    }
    return { settingsAdded, collectionsChecked };
  }
}
