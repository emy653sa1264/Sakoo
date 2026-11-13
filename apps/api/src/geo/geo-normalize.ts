/** Stored form of a catalog name: NFC, Arabic yeh/kaf to Persian, spaces collapsed. ZWNJ is kept (meaningful in Persian). Mirrors apps/admin catalog/model.ts. */
export function normalizeName(s: string): string {
  return s.normalize('NFC').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim();
}

/** Search/uniqueness key: also drops ALL spaces and ZWNJ/ZWJ/tatweel/diacritics (so «نسیم‌شهر» and «نسیم شهر» collide), folds digits to Latin and case. Mirrors apps/web registration/useGeo.ts normalizeSearch. */
export function searchKey(s: string): string {
  return normalizeName(s)
    .replace(/ى/g, 'ی')
    .replace(/[‌‍ـً-ٟ]/g, '')
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .toLowerCase()
    .replace(/\s+/g, '');
}

const collator = new Intl.Collator('fa');
export const byPersianName = <T extends { name: string }>(a: T, b: T): number => collator.compare(a.name, b.name);

export const NAME_MIN = 2;
export const NAME_MAX = 60;
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const OBJECT_ID_RE = /^[0-9a-f]{24}$/;
