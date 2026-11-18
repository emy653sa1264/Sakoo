/**
 * Pure competition category engine: age group, gender, weight class, skill level.
 * No I/O; everything is deterministic and unit-tested. Weights are kilograms.
 */

export const Gender = { Male: 'male', Female: 'female' } as const;
export type Gender = (typeof Gender)[keyof typeof Gender];
export const GenderLabels: Record<Gender, string> = { male: 'آقایان', female: 'بانوان' };

export const SkillLevels = ['beginner', 'intermediate', 'advanced', 'elite'] as const;
export type SkillLevel = (typeof SkillLevels)[number];
export const SkillLevelLabels: Record<SkillLevel, string> = { beginner: 'مبتدی', intermediate: 'متوسط', advanced: 'پیشرفته', elite: 'نخبه' };

/** The four supported weight models (engine spec): fixed classes, ranges, per-event dynamic classes, open weight. */
export const WeightModels = ['fixed', 'range', 'dynamic', 'open'] as const;
export type WeightModel = (typeof WeightModels)[number];
export const WeightModelLabels: Record<WeightModel, string> = { fixed: 'اوزان ثابت (رسمی)', range: 'بازه‌های وزنی', dynamic: 'اوزان پویا', open: 'وزن آزاد' };

export interface AgeGroup {
  key: string;
  name: string;
  /** Whole years, inclusive. */
  minAge: number;
  /** Inclusive; absent = no upper limit. */
  maxAge?: number;
}

export interface WeightClass {
  key: string;
  name: string;
  /** `any` matches both genders. */
  gender: Gender | 'any';
  /** An age group key, or `any`. */
  ageGroup: string;
  /** range / dynamic / open models: inclusive lower bound (default 0). Ignored by `fixed`, which starts after the previous class. */
  minWeight?: number;
  /** Inclusive upper bound; absent = open-ended (no ceiling). */
  maxWeight?: number;
}

export const DEFAULT_AGE_GROUPS: AgeGroup[] = [
  { key: 'children', name: 'کودکان', minAge: 8, maxAge: 11 },
  { key: 'cadets', name: 'نوجوانان', minAge: 12, maxAge: 17 },
  { key: 'juniors', name: 'جوانان', minAge: 18, maxAge: 23 },
  { key: 'seniors', name: 'بزرگسالان', minAge: 24 },
];

export const MAX_WEIGHT_KG = 300;

const isoDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

/** Whole years between `birthDate` and `onDate` (both YYYY-MM-DD). NaN for an invalid date or a birth after `onDate`. */
export function ageOn(birthDate: string, onDate: string): number {
  if (!isoDate(birthDate) || !isoDate(onDate) || birthDate > onDate) return NaN;
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [oy, om, od] = onDate.split('-').map(Number);
  return oy - by - (om < bm || (om === bm && od < bd) ? 1 : 0);
}

export function assignAgeGroup(groups: AgeGroup[], age: number): AgeGroup | null {
  if (!Number.isFinite(age)) return null;
  return groups.find((g) => age >= g.minAge && (g.maxAge === undefined || age <= g.maxAge)) ?? null;
}

// ── weight classes ─────────────────────────────────────────────────────────

interface Bounds {
  lo: number;
  loExclusive: boolean;
  hi: number; // Infinity = open-ended
}

const scopeMatches = (c: WeightClass, gender: Gender, ageGroup: string) => (c.gender === 'any' || c.gender === gender) && (c.ageGroup === 'any' || c.ageGroup === ageGroup);
const scopesIntersect = (a: WeightClass, b: WeightClass) =>
  (a.gender === 'any' || b.gender === 'any' || a.gender === b.gender) && (a.ageGroup === 'any' || b.ageGroup === 'any' || a.ageGroup === b.ageGroup);

/** Interval of every class. `fixed`: (previous max in an intersecting scope, own max]; other models: [min, max]. */
function boundsOf(classes: WeightClass[], model: WeightModel): Bounds[] {
  return classes.map((c) => {
    const hi = c.maxWeight ?? Infinity;
    if (model === 'fixed') {
      let lo = 0;
      let exclusive = false;
      for (const o of classes) {
        if (o === c || !scopesIntersect(c, o)) continue;
        const oh = o.maxWeight ?? Infinity;
        if (oh < hi && oh >= lo) {
          lo = oh;
          exclusive = true;
        }
      }
      return { lo, loExclusive: exclusive, hi };
    }
    return { lo: c.minWeight ?? 0, loExclusive: false, hi };
  });
}

const intersect = (a: Bounds, b: Bounds) => {
  if (a.hi < b.lo || b.hi < a.lo) return false;
  if (a.hi === b.lo && b.loExclusive) return false;
  if (b.hi === a.lo && a.loExclusive) return false;
  return true;
};

/** Returns Persian error messages (empty when valid): bounds, duplicate keys, and overlapping classes in one scope. */
export function validateWeightClasses(classes: WeightClass[], model: WeightModel, ageGroupKeys?: string[]): string[] {
  const errors: string[] = [];
  const keys = new Set<string>();
  for (const c of classes) {
    if (keys.has(c.key)) errors.push(`کلید دستهٔ وزنی «${c.name}» تکراری است.`);
    keys.add(c.key);
    if (c.minWeight !== undefined && (c.minWeight < 0 || c.minWeight > MAX_WEIGHT_KG)) errors.push(`حداقل وزن «${c.name}» معتبر نیست.`);
    if (c.maxWeight !== undefined && (c.maxWeight <= 0 || c.maxWeight > MAX_WEIGHT_KG)) errors.push(`حداکثر وزن «${c.name}» معتبر نیست.`);
    if (c.minWeight !== undefined && c.maxWeight !== undefined && c.minWeight > c.maxWeight) errors.push(`حداقل وزن «${c.name}» از حداکثر بیشتر است.`);
    if (ageGroupKeys && c.ageGroup !== 'any' && !ageGroupKeys.includes(c.ageGroup)) errors.push(`گروه سنی «${c.ageGroup}» برای «${c.name}» تعریف نشده است.`);
  }
  if (errors.length) return errors;
  const b = boundsOf(classes, model);
  for (let i = 0; i < classes.length; i++) {
    for (let j = i + 1; j < classes.length; j++) {
      if (scopesIntersect(classes[i], classes[j]) && intersect(b[i], b[j])) errors.push(`بازهٔ وزنی «${classes[i].name}» با «${classes[j].name}» همپوشانی دارد.`);
    }
  }
  return errors;
}

/**
 * The class a verified weight belongs to, or null. Never falls back to the "nearest" class: a weight above every
 * ceiling (and no open class) is not assignable.
 */
export function assignWeightClass(classes: WeightClass[], model: WeightModel, p: { gender: Gender; ageGroup: string; weight: number }): WeightClass | null {
  if (!Number.isFinite(p.weight) || p.weight <= 0 || p.weight > MAX_WEIGHT_KG) return null;
  const scoped = classes.filter((c) => scopeMatches(c, p.gender, p.ageGroup));
  const bounds = boundsOf(scoped, model);
  const hits = scoped.filter((_, i) => {
    const b = bounds[i];
    const aboveLo = b.loExclusive ? p.weight > b.lo : p.weight >= b.lo;
    return aboveLo && p.weight <= b.hi;
  });
  const specificity = (c: WeightClass) => (c.gender === 'any' ? 0 : 1) + (c.ageGroup === 'any' ? 0 : 1);
  return hits.sort((a, b) => specificity(b) - specificity(a))[0] ?? null;
}

// ── categorization ─────────────────────────────────────────────────────────

export interface CategoryConfig {
  ageGroups: AgeGroup[];
  weightClasses: WeightClass[];
  weightModel: WeightModel;
  genders: Gender[];
  splitBySkill: boolean;
  /** Competition date (YYYY-MM-DD): age is measured on this day. */
  onDate: string;
}

export interface AthleteProfile {
  birthDate: string;
  gender: Gender;
  /** Verified weight when weighed in, else the declared one. */
  weight?: number;
  skillLevel?: SkillLevel;
}

export interface Category {
  key: string;
  label: string;
  ageGroup: string;
  gender: Gender;
  weightClass: string | null;
  skillLevel: SkillLevel | null;
}

export type CategorizeFailure = 'GENDER_INELIGIBLE' | 'AGE_INELIGIBLE' | 'WEIGHT_REQUIRED' | 'WEIGHT_INELIGIBLE';
export type CategorizeResult = { ok: true; category: Category; age: number } | { ok: false; code: CategorizeFailure; message: string };

export function categoryKey(c: { ageGroup: string; gender: Gender; weightClass: string | null; skillLevel: SkillLevel | null }): string {
  return `${c.ageGroup}|${c.gender}|${c.weightClass ?? 'all'}|${c.skillLevel ?? '-'}`;
}

export function categorize(p: AthleteProfile, cfg: CategoryConfig): CategorizeResult {
  if (!cfg.genders.includes(p.gender)) return { ok: false, code: 'GENDER_INELIGIBLE', message: 'جنسیت شما در این مسابقه مجاز نیست.' };
  const age = ageOn(p.birthDate, cfg.onDate);
  const group = assignAgeGroup(cfg.ageGroups, age);
  if (!group) return { ok: false, code: 'AGE_INELIGIBLE', message: 'سن شما در هیچ‌یک از گروه‌های سنی این مسابقه نمی‌گنجد.' };
  let cls: WeightClass | null = null;
  const scoped = cfg.weightClasses.filter((c) => scopeMatches(c, p.gender, group.key));
  if (scoped.length) {
    if (p.weight === undefined) return { ok: false, code: 'WEIGHT_REQUIRED', message: 'وزن را وارد کنید.' };
    cls = assignWeightClass(cfg.weightClasses, cfg.weightModel, { gender: p.gender, ageGroup: group.key, weight: p.weight });
    if (!cls) return { ok: false, code: 'WEIGHT_INELIGIBLE', message: 'وزن شما در هیچ‌یک از دسته‌های وزنی این مسابقه نمی‌گنجد.' };
  }
  const skillLevel = cfg.splitBySkill ? (p.skillLevel ?? 'beginner') : null;
  const base = { ageGroup: group.key, gender: p.gender, weightClass: cls?.key ?? null, skillLevel };
  const label = [group.name, GenderLabels[p.gender], cls?.name, skillLevel ? SkillLevelLabels[skillLevel] : undefined].filter(Boolean).join(' · ');
  return { ok: true, age, category: { ...base, key: categoryKey(base), label } };
}
