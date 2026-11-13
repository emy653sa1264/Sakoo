import { loadGeoData, SPORTS_SEED } from '../src/geo/geo-seed';
import { byPersianName, normalizeName, searchKey } from '../src/geo/geo-normalize';

const { provinces, cities } = loadGeoData();
const ARABIC = /[يك]/;

describe('geo seed data (no DB)', () => {
  it('has exactly 31 provinces with unique codes and names', () => {
    expect(provinces).toHaveLength(31);
    expect(new Set(provinces.map((p) => p.code)).size).toBe(31);
    expect(new Set(provinces.map((p) => p.name)).size).toBe(31);
  });

  it('every city references an existing province and codes/names are unique per scope', () => {
    const codes = new Set(provinces.map((p) => p.code));
    expect(cities.length).toBeGreaterThan(1000);
    expect(cities.every((c) => codes.has(c.provinceCode))).toBe(true);
    expect(new Set(cities.map((c) => c.code)).size).toBe(cities.length);
    expect(new Set(cities.map((c) => `${c.provinceCode}|${searchKey(c.name)}`)).size).toBe(cities.length);
  });

  it('every province has cities and the capital cities are where expected', () => {
    for (const p of provinces) expect(cities.some((c) => c.provinceCode === p.code)).toBe(true);
    const tehran = provinces.find((p) => p.name === 'تهران')!;
    const fars = provinces.find((p) => p.name === 'فارس')!;
    expect(cities.some((c) => c.provinceCode === tehran.code && c.name === 'تهران')).toBe(true);
    expect(cities.some((c) => c.provinceCode === fars.code && c.name === 'شیراز')).toBe(true);
  });

  it('names are NFC Persian: no Arabic yeh/kaf, no stray digits or surrounding space, "و" spaced in compound names', () => {
    for (const n of [...provinces.map((p) => p.name), ...cities.map((c) => c.name)]) {
      expect(ARABIC.test(n)).toBe(false);
      expect(n).toBe(normalizeName(n));
      expect(n).toBe(n.normalize('NFC'));
      expect(/\d/.test(n)).toBe(false);
    }
    expect(provinces.map((p) => p.name)).toEqual(expect.arrayContaining(['چهارمحال و بختیاری', 'سیستان و بلوچستان', 'کهگیلویه و بویراحمد']));
  });

  it('the sports seed holds exactly the 13 names of v1.1 6-2 with unique Latin slugs', () => {
    expect(SPORTS_SEED.map((s) => s.name)).toEqual([
      'تکواندو', 'کاراته', 'جودو', 'ووشو', 'کشتی', 'بوکس', 'ژیمناستیک', 'شنا', 'فوتبال', 'والیبال', 'بسکتبال', 'بدنسازی', 'سایر',
    ]);
    expect(new Set(SPORTS_SEED.map((s) => s.slug)).size).toBe(13);
    expect(SPORTS_SEED.every((s) => /^[a-z]+$/.test(s.slug))).toBe(true);
  });
});

describe('normalisation', () => {
  it('normalizeName maps Arabic yeh/kaf, collapses spaces, keeps ZWNJ', () => {
    expect(normalizeName('  علي   كريم ')).toBe('علی کریم');
    expect(normalizeName('می‌خواهم')).toBe('می‌خواهم');
  });
  it('searchKey folds yeh/kaf/alef maksura, ZWNJ, tatweel, digits and case', () => {
    expect(searchKey('كاشان')).toBe(searchKey('کاشان'));
    expect(searchKey('می‌مه')).toBe(searchKey('میمه'));
    expect(searchKey('کـاشان')).toBe('کاشان');
    expect(searchKey('منطقه ۱')).toBe('منطقه1');
    expect(searchKey('  AbC  d ')).toBe('abcd');
  });
  it('searchKey ignores spaces and ZWNJ so نسیم‌شهر and نسیم شهر collide', () => {
    expect(searchKey('نسیم‌شهر')).toBe(searchKey('نسیم شهر'));
  });
  it('byPersianName orders Persian letters alphabetically', () => {
    const names = ['یزد', 'تهران', 'الف', 'پ', 'ب'].map((name) => ({ name }));
    expect(names.sort(byPersianName).map((n) => n.name)).toEqual(['الف', 'ب', 'پ', 'تهران', 'یزد']);
  });
});
