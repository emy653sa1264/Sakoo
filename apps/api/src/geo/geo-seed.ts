import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AnyBulkWriteOperation, Connection, Model, Types } from 'mongoose';
import { City, CitySchema } from './city.schema';
import { normalizeName, searchKey } from './geo-normalize';
import { Province, ProvinceSchema } from './province.schema';
import { Sport, SportSchema } from './sport.schema';

export interface ProvinceSeed { code: number; name: string }
export interface CitySeed { code: number; provinceCode: number; name: string }
export interface SportSeed { name: string; slug: string }

/** The 13 sports named in docs/v1.1/11-province-city-sport-fields.md section 6-2 (order = list order). Slugs are Latin identifiers for those names. */
export const SPORTS_SEED: readonly SportSeed[] = [
  { name: 'تکواندو', slug: 'taekwondo' },
  { name: 'کاراته', slug: 'karate' },
  { name: 'جودو', slug: 'judo' },
  { name: 'ووشو', slug: 'wushu' },
  { name: 'کشتی', slug: 'wrestling' },
  { name: 'بوکس', slug: 'boxing' },
  { name: 'ژیمناستیک', slug: 'gymnastics' },
  { name: 'شنا', slug: 'swimming' },
  { name: 'فوتبال', slug: 'football' },
  { name: 'والیبال', slug: 'volleyball' },
  { name: 'بسکتبال', slug: 'basketball' },
  { name: 'بدنسازی', slug: 'bodybuilding' },
  { name: 'سایر', slug: 'other' },
];

export const GEO_DATA_DIR = resolve(__dirname, '../../data/geo');

export function loadGeoData(dir = GEO_DATA_DIR): { provinces: ProvinceSeed[]; cities: CitySeed[] } {
  return {
    provinces: JSON.parse(readFileSync(resolve(dir, 'provinces.json'), 'utf8')) as ProvinceSeed[],
    cities: JSON.parse(readFileSync(resolve(dir, 'cities.json'), 'utf8')) as CitySeed[],
  };
}

export interface SeedReport {
  provinces: { inserted: number; existing: number };
  cities: { inserted: number; existing: number; conflicts: number };
  sports: { inserted: number; existing: number; conflicts: number };
  /** Rows whose stored searchKey differed from searchKey(name) and was rewritten (names are never touched). */
  rekeyed: number;
}

interface BulkOutcome { inserted: number; modified: number; conflicts: number }

/** Unordered bulk upsert in chunks; duplicate-key failures (collision with an admin-created row) are counted, anything else throws. */
async function bulk(model: Model<any>, ops: AnyBulkWriteOperation<any>[]): Promise<BulkOutcome> {
  const out: BulkOutcome = { inserted: 0, modified: 0, conflicts: 0 };
  for (let i = 0; i < ops.length; i += 500) {
    try {
      const r = await model.bulkWrite(ops.slice(i, i + 500), { ordered: false });
      out.inserted += r.upsertedCount;
      out.modified += r.modifiedCount;
    } catch (e) {
      const err = e as { code?: number; result?: { upsertedCount?: number; modifiedCount?: number }; writeErrors?: { err?: { code?: number }; code?: number }[] };
      const errors = err.writeErrors ?? [];
      if (!errors.length || errors.some((w) => (w.err?.code ?? w.code) !== 11000)) throw e;
      out.inserted += err.result?.upsertedCount ?? 0;
      out.modified += err.result?.modifiedCount ?? 0;
      out.conflicts += errors.length;
    }
  }
  return out;
}

/** Rewrites searchKey (only where it differs from searchKey(current name)), so a changed folding rule or an admin rename never leaves a stale key. */
async function rekey(model: Model<any>): Promise<number> {
  const ops: AnyBulkWriteOperation<any>[] = [];
  for (const r of await model.find({}, { name: 1, searchKey: 1 }).lean<{ _id: Types.ObjectId; name: string; searchKey?: string }[]>()) {
    const key = searchKey(r.name);
    if (r.searchKey !== key) ops.push({ updateOne: { filter: { _id: r._id }, update: { $set: { searchKey: key } } } });
  }
  return ops.length ? (await bulk(model, ops)).modified : 0;
}

/**
 * Idempotent: inserts rows that are missing (matched by stable `code` / `slug`), never updates or deletes existing rows,
 * so admin renames and deactivations survive a re-run. A row that collides with an admin-created one on a unique name is
 * counted as a conflict and skipped.
 */
export async function seedGeo(conn: Connection, data = loadGeoData()): Promise<SeedReport> {
  const provinces = conn.models[Province.name] ?? conn.model(Province.name, ProvinceSchema);
  const cities = conn.models[City.name] ?? conn.model(City.name, CitySchema);
  const sports = conn.models[Sport.name] ?? conn.model(Sport.name, SportSchema);
  await Promise.all([provinces.init(), cities.init(), sports.init()]);
  const report: SeedReport = {
    provinces: { inserted: 0, existing: 0 },
    cities: { inserted: 0, existing: 0, conflicts: 0 },
    sports: { inserted: 0, existing: 0, conflicts: 0 },
    rekeyed: 0,
  };

  const provinceOps = data.provinces.map((p) => {
    const name = normalizeName(p.name);
    return { updateOne: { filter: { code: p.code }, update: { $setOnInsert: { code: p.code, name, searchKey: searchKey(name) } }, upsert: true } };
  });
  const pr = await bulk(provinces, provinceOps);
  report.provinces = { inserted: pr.inserted, existing: provinceOps.length - pr.inserted - pr.conflicts };

  const provinceIds = new Map<number, Types.ObjectId>();
  for (const p of await provinces.find().lean<{ _id: Types.ObjectId; code: number }[]>()) provinceIds.set(p.code, p._id);

  const cityOps = data.cities.map((c) => {
    const provinceId = provinceIds.get(c.provinceCode);
    if (!provinceId) throw new Error(`city ${c.code} references unknown province code ${c.provinceCode}`);
    const name = normalizeName(c.name);
    return { updateOne: { filter: { code: c.code }, update: { $setOnInsert: { code: c.code, provinceId, name, searchKey: searchKey(name) } }, upsert: true } };
  });
  const cr = await bulk(cities, cityOps);
  report.cities = { inserted: cr.inserted, existing: cityOps.length - cr.inserted - cr.conflicts, conflicts: cr.conflicts };

  const sportOps = SPORTS_SEED.map((s, order) => {
    const name = normalizeName(s.name);
    return { updateOne: { filter: { slug: s.slug }, update: { $setOnInsert: { slug: s.slug, name, searchKey: searchKey(name), active: true, order } }, upsert: true } };
  });
  const sr = await bulk(sports, sportOps);
  report.sports = { inserted: sr.inserted, existing: sportOps.length - sr.inserted - sr.conflicts, conflicts: sr.conflicts };
  for (const model of [provinces, cities, sports]) report.rekeyed += await rekey(model);
  return report;
}
