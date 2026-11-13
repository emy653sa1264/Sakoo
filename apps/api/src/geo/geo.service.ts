import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/errors';
import { guardedRead } from '../common/db-guard';
import { City } from './city.schema';
import { NAME_MAX, NAME_MIN, OBJECT_ID_RE, SLUG_RE, byPersianName, normalizeName, searchKey } from './geo-normalize';
import { Province } from './province.schema';
import { Sport } from './sport.schema';

export interface Actor {
  id: string;
  role: string;
}
export interface SportView { id: string; name: string; slug: string; active: boolean; order: number }
export interface CityView { id: string; name: string; provinceId: string }
export interface RefView { id: string; name: string }

type SportRaw = Sport & { _id: Types.ObjectId };
type CityRaw = City & { _id: Types.ObjectId };
type ProvinceRaw = Province & { _id: Types.ObjectId };

const sportView = (s: SportRaw): SportView => ({ id: String(s._id), name: s.name, slug: s.slug, active: s.active, order: s.order });
const cityView = (c: CityRaw): CityView => ({ id: String(c._id), name: c.name, provinceId: String(c.provinceId) });

function objectId(id: string): Types.ObjectId {
  if (!OBJECT_ID_RE.test(id)) throw new AppError('NOT_FOUND', 404);
  return new Types.ObjectId(id);
}
function validName(raw: string): string {
  const n = normalizeName(raw);
  if (n.length < NAME_MIN || n.length > NAME_MAX) throw new AppError('VALIDATION_FAILED', 400, { fields: ['name'] });
  return n;
}
const isDup = (e: unknown): e is { code: number; keyPattern?: Record<string, unknown>; message?: string } =>
  (e as { code?: number })?.code === 11000;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class GeoService {
  constructor(
    @InjectModel(Province.name) private readonly provinces: Model<Province>,
    @InjectModel(City.name) private readonly cities: Model<City>,
    @InjectModel(Sport.name) private readonly sports: Model<Sport>,
    private readonly audit: AuditService,
  ) {}

  // ---- public reads ----
  async listProvinces(): Promise<RefView[]> {
    const rows = await guardedRead(this.provinces.find().lean<ProvinceRaw[]>().exec());
    return rows.sort(byPersianName).map((p) => ({ id: String(p._id), name: p.name }));
  }

  async listCities(provinceId: string, q?: string): Promise<RefView[]> {
    const pid = objectId(provinceId);
    if (!(await guardedRead(this.provinces.exists({ _id: pid }).exec()))) throw new AppError('NOT_FOUND', 404);
    const key = q === undefined ? '' : searchKey(q);
    const filter: Record<string, unknown> = { provinceId: pid };
    if (key) filter.searchKey = { $regex: escapeRe(key) };
    const rows = await guardedRead(this.cities.find(filter).lean<CityRaw[]>().exec());
    return rows.sort(byPersianName).map((c) => ({ id: String(c._id), name: c.name }));
  }

  async listActiveSports(): Promise<RefView[]> {
    const rows = await guardedRead(this.sports.find({ active: true }).lean<SportRaw[]>().exec());
    return rows.sort(byPersianName).map((s) => ({ id: String(s._id), name: s.name }));
  }

  /**
   * Registration check: names of the invalid fields (empty = ok). The province must exist, the city must belong to it
   * (checked only when the province is valid) and the sport must exist and be active.
   */
  async invalidSelection(provinceId: string, cityId: string, sportId: string): Promise<string[]> {
    const bad: string[] = [];
    const pOk = OBJECT_ID_RE.test(provinceId) && !!(await guardedRead(this.provinces.exists({ _id: new Types.ObjectId(provinceId) }).exec()));
    if (!pOk) bad.push('provinceId');
    else if (!OBJECT_ID_RE.test(cityId) || !(await guardedRead(this.cities.exists({ _id: new Types.ObjectId(cityId), provinceId: new Types.ObjectId(provinceId) }).exec()))) {
      bad.push('cityId');
    }
    if (!OBJECT_ID_RE.test(sportId) || !(await guardedRead(this.sports.exists({ _id: new Types.ObjectId(sportId), active: true }).exec()))) {
      bad.push('sportId');
    }
    return bad;
  }

  // ---- admin sports ----
  async listAllSports(): Promise<SportView[]> {
    const rows = await guardedRead(this.sports.find().lean<SportRaw[]>().exec());
    return rows.sort((a, b) => a.order - b.order || byPersianName(a, b)).map(sportView);
  }

  async createSport(input: { name: string; slug?: string }, actor: Actor): Promise<SportView> {
    const name = validName(input.name);
    const _id = new Types.ObjectId();
    const slug = input.slug === undefined || input.slug.trim() === '' ? `sport-${_id}` : input.slug.trim();
    if (!SLUG_RE.test(slug)) throw new AppError('VALIDATION_FAILED', 400, { fields: ['slug'] });
    const last = await guardedRead(this.sports.findOne().sort({ order: -1 }).lean<SportRaw>().exec());
    const order = (last?.order ?? -1) + 1;
    try {
      await guardedRead(this.sports.create({ _id, name, searchKey: searchKey(name), slug, active: true, order }));
    } catch (e) {
      throw this.sportDup(e);
    }
    await this.record(actor, 'catalog.sport.create', 'sport', _id);
    return { id: String(_id), name, slug, active: true, order };
  }

  async updateSport(id: string, input: { name?: string; order?: number }, actor: Actor): Promise<SportView> {
    const set: Partial<Sport> = {};
    const _id = objectId(id);
    if (input.name !== undefined) {
      set.name = validName(input.name);
      set.searchKey = searchKey(set.name);
    }
    if (input.order !== undefined) set.order = input.order;
    if (!Object.keys(set).length) throw new AppError('VALIDATION_FAILED', 400, { fields: ['name', 'order'] });
    return this.writeSport(_id, set, 'catalog.sport.update', actor);
  }

  async setSportActive(id: string, active: boolean, actor: Actor): Promise<SportView> {
    return this.writeSport(objectId(id), { active }, 'catalog.sport.set_active', actor);
  }

  private async writeSport(_id: Types.ObjectId, set: Partial<Sport>, action: string, actor: Actor): Promise<SportView> {
    let row: SportRaw | null;
    try {
      row = await guardedRead(
        this.sports.findOneAndUpdate({ _id }, { $set: set }, { new: true }).lean<SportRaw>().exec()
      );
    } catch (e) {
      throw this.sportDup(e);
    }
    if (!row) throw new AppError('NOT_FOUND', 404);
    await this.record(actor, action, 'sport', _id);
    return sportView(row);
  }

  private sportDup(e: unknown): unknown {
    if (!isDup(e)) return e;
    const slugClash = e.keyPattern ? 'slug' in e.keyPattern : /slug/.test(e.message ?? '');
    return new AppError(slugClash ? 'SPORT_SLUG_TAKEN' : 'SPORT_NAME_TAKEN', 409);
  }

  // ---- admin cities ----
  async createCity(input: { provinceId: string; name: string }, actor: Actor): Promise<CityView> {
    const pid = objectId(input.provinceId);
    const name = validName(input.name);
    if (!(await guardedRead(this.provinces.exists({ _id: pid }).exec()))) throw new AppError('NOT_FOUND', 404);
    const _id = new Types.ObjectId();
    try {
      await guardedRead(this.cities.create({ _id, provinceId: pid, name, searchKey: searchKey(name) }));
    } catch (e) {
      throw isDup(e) ? new AppError('CITY_NAME_TAKEN', 409) : e;
    }
    await this.record(actor, 'catalog.city.create', 'city', _id);
    return { id: String(_id), name, provinceId: String(pid) };
  }

  async renameCity(id: string, rawName: string, actor: Actor): Promise<CityView> {
    const _id = objectId(id);
    const name = validName(rawName);
    let row: CityRaw | null;
    try {
      row = await guardedRead(
        this.cities.findOneAndUpdate({ _id }, { $set: { name, searchKey: searchKey(name) } }, { new: true }).lean<CityRaw>().exec(),
      );
    } catch (e) {
      throw isDup(e) ? new AppError('CITY_NAME_TAKEN', 409) : e;
    }
    if (!row) throw new AppError('NOT_FOUND', 404);
    await this.record(actor, 'catalog.city.update', 'city', _id);
    return cityView(row);
  }

  /** Audit meta carries the id only. */
  private record(actor: Actor, action: string, targetType: string, id: Types.ObjectId): Promise<void> {
    return this.audit.record({ actorId: actor.id, actorRole: actor.role, action, targetType, targetId: String(id), meta: { id: String(id) } });
  }
}
