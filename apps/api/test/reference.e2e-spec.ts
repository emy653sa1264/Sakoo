import { createTestApp, TestApp } from './test-app.js';
import { ReferenceService } from '../src/reference/reference.service.js';

describe('reference data', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });

  it('lists all 31 provinces publicly', async () => {
    const res = await t.http().get('/api/v1/reference/provinces').expect(200);
    expect(res.body).toHaveLength(31);
    expect(res.body).toContainEqual({ id: 'fars', name: 'فارس' });
    expect(res.body).toContainEqual({ id: 'tehran', name: 'تهران' });
  });

  it('lists cities of a province', async () => {
    const res = await t.http().get('/api/v1/reference/provinces/fars/cities').expect(200);
    expect(res.body).toEqual(expect.arrayContaining([
      { id: 'fars-shiraz', name: 'شیراز' },
      { id: 'fars-marvdasht', name: 'مرودشت' },
      { id: 'fars-kazerun', name: 'کازرون' },
    ]));
  });

  it('unknown province → 404', async () => {
    const res = await t.http().get('/api/v1/reference/provinces/nowhere/cities').expect(404);
    expect(res.body.code).toBe('PROVINCE_NOT_FOUND');
  });

  it('lists disciplines', async () => {
    const res = await t.http().get('/api/v1/reference/disciplines').expect(200);
    const ids = res.body.map((d: { id: string }) => d.id);
    expect(ids).toEqual(expect.arrayContaining(['taekwondo', 'wushu', 'kungfu', 'karate', 'judo', 'gymnastics', 'kickboxing']));
    expect(res.body).toContainEqual({ id: 'taekwondo', name: 'تکواندو' });
  });

  it('service validators', () => {
    const ref = t.app.get(ReferenceService);
    expect(ref.isValidCity('fars', 'fars-shiraz')).toBe(true);
    expect(ref.isValidCity('tehran', 'fars-shiraz')).toBe(false);
    expect(ref.isValidDiscipline('wushu')).toBe(true);
    expect(ref.isValidDiscipline('chess')).toBe(false);
    expect(ref.cityName('fars-shiraz')).toBe('شیراز');
  });
});
