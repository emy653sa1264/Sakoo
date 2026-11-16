import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Model, Types } from 'mongoose';
import { Redis } from 'ioredis';
import { normalizePersianText } from '@seko/shared';
import { REDIS } from '../common/redis.module.js';
import { rateLimitWait, tooManyRequests } from '../common/rate-limit.js';
import { Discipline } from './discipline.schema.js';

export interface NamedItem {
  id: string;
  name: string;
}
interface RawProvince {
  id: string;
  name: string;
  cities: [string, string][];
}
interface CachedDiscipline extends NamedItem {
  status: 'approved' | 'pending';
  suggestedBy: Set<string>;
  order: number;
}

/** New sports one user may suggest per day (picking an existing one never counts). */
export const DISCIPLINE_SUGGESTIONS_PER_DAY = 3;

const fromDoc = (d: { _id: string; name: string; status: 'approved' | 'pending'; suggestedBy?: Types.ObjectId[]; order?: number }): CachedDiscipline => ({
  id: d._id,
  name: d.name,
  status: d.status,
  suggestedBy: new Set((d.suggestedBy ?? []).map(String)),
  order: d.order ?? 1000,
});

const load = <T>(file: string): T => JSON.parse(readFileSync(new URL(`./data/${file}`, import.meta.url), 'utf8'));

/** Comparison key for sport names: Arabic letters, spacing, ZWNJ, tatweel and hyphens never make a new sport. */
export const disciplineKey = (name: string) =>
  normalizePersianText(name)
    .replace(/[‌ـ\-\s]/g, '')
    .toLowerCase();

/**
 * Reference data. Provinces and cities are static files; disciplines live in MongoDB (seeded from the file) and are
 * mirrored in memory so the many synchronous checks (`isValidDiscipline`, `disciplineName`) stay cheap.
 * City ids are `<provinceId>-<citySlug>`.
 */
@Injectable()
export class ReferenceService implements OnModuleInit {
  private readonly log = new Logger('Reference');
  readonly provinces: NamedItem[];
  private readonly citiesByProvince = new Map<string, NamedItem[]>();
  private readonly cityNames = new Map<string, string>();
  private readonly provinceNames: Map<string, string>;
  private readonly builtIn = load<NamedItem[]>('disciplines.json');
  private readonly byId = new Map<string, CachedDiscipline>();
  private readonly byKey = new Map<string, CachedDiscipline>();

  constructor(
    @InjectModel(Discipline.name) private readonly model: Model<Discipline>,
    @Inject(REDIS) private readonly redis: Redis,
  ) {
    const raw = load<RawProvince[]>('provinces.json');
    this.provinces = raw.map(({ id, name }) => ({ id, name }));
    this.provinceNames = new Map(this.provinces.map((p) => [p.id, p.name]));
    for (const p of raw) {
      const cities = p.cities.map(([slug, name]) => ({ id: `${p.id}-${slug}`, name }));
      this.citiesByProvince.set(p.id, cities);
      cities.forEach((c) => this.cityNames.set(c.id, c.name));
    }
    // Usable before the database answers (and in contexts without it).
    this.builtIn.forEach((d, i) => this.remember({ ...d, status: 'approved', suggestedBy: new Set(), order: i }));
  }

  async onModuleInit() {
    try {
      await this.model.bulkWrite(
        this.builtIn.map((d, i) => ({
          updateOne: {
            filter: { _id: d.id },
            update: { $set: { name: d.name, key: disciplineKey(d.name), status: 'approved', order: i } },
            upsert: true,
          },
        })),
      );
      for (const d of await this.model.find().lean()) {
        this.remember(fromDoc(d));
      }
    } catch (e) {
      this.log.error(`could not load disciplines, using the built-in list: ${String(e)}`);
    }
  }

  private remember(d: CachedDiscipline) {
    this.byId.set(d.id, d);
    this.byKey.set(disciplineKey(d.name), d);
  }

  /** The public list: approved sports, built-ins first. */
  get disciplines(): NamedItem[] {
    return [...this.byId.values()]
      .filter((d) => d.status === 'approved')
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'fa'))
      .map(({ id, name }) => ({ id, name }));
  }

  citiesOf(provinceId: string): NamedItem[] | undefined {
    return this.citiesByProvince.get(provinceId);
  }

  isValidCity(provinceId: string, cityId: string): boolean {
    return !!this.citiesByProvince.get(provinceId)?.some((c) => c.id === cityId);
  }

  /** Approved sports; a pending one only for the user who suggested it (in their own application). */
  isValidDiscipline(id: string, forUserId?: string | Types.ObjectId): boolean {
    const d = this.byId.get(id);
    if (!d) return false;
    return d.status === 'approved' || (!!forUserId && d.suggestedBy.has(String(forUserId)));
  }

  isPendingDiscipline(id: string): boolean {
    return this.byId.get(id)?.status === 'pending';
  }

  cityName(id: string): string | undefined {
    return this.cityNames.get(id);
  }

  provinceName(id: string): string | undefined {
    return this.provinceNames.get(id);
  }

  disciplineName(id: string): string | undefined {
    return this.byId.get(id)?.name;
  }

  /**
   * «رشتهٔ من در فهرست نیست». Returns the existing sport when the name matches one (any status), otherwise records a
   * pending suggestion owned by `userId`.
   */
  async suggestDiscipline(userId: Types.ObjectId, rawName: string): Promise<NamedItem & { pending: boolean }> {
    const name = normalizePersianText(rawName);
    const key = disciplineKey(name);
    const found = this.byKey.get(key);
    if (found) {
      // Someone else suggested it first: this person may use it too (no squatting a name to block others).
      if (found.status === 'pending' && !found.suggestedBy.has(String(userId))) {
        await this.model.updateOne({ _id: found.id }, { $addToSet: { suggestedBy: userId } });
        found.suggestedBy.add(String(userId));
      }
      return { id: found.id, name: found.name, pending: found.status === 'pending' };
    }
    if (await rateLimitWait(this.redis, `discipline-suggest:${userId}`, DISCIPLINE_SUGGESTIONS_PER_DAY, 86_400)) throw tooManyRequests();
    const id = `d-${randomBytes(5).toString('hex')}`;
    try {
      await this.model.create({ _id: id, name, key, status: 'pending', suggestedBy: [userId], order: 1000 });
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
      // Same name suggested at the same moment by someone else: use theirs.
      const other = await this.model.findOneAndUpdate({ key }, { $addToSet: { suggestedBy: userId } }, { returnDocument: 'after' }).lean();
      if (!other) throw e;
      this.remember(fromDoc(other));
      return { id: other._id, name: other.name, pending: other.status === 'pending' };
    }
    this.remember({ id, name, status: 'pending', suggestedBy: new Set([String(userId)]), order: 1000 });
    return { id, name, pending: true };
  }

  /** Publishes pending sports (called when an admin approves an application that uses them). */
  async approveDisciplines(ids: string[]): Promise<void> {
    const pending = ids.filter((id) => this.isPendingDiscipline(id));
    if (!pending.length) return;
    await this.model.updateMany({ _id: { $in: pending } }, { $set: { status: 'approved' } });
    for (const id of pending) this.remember({ ...this.byId.get(id)!, status: 'approved' });
  }
}
