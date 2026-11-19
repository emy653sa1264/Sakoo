import { createTestApp, TestApp } from './test-app.js';
import { auth, login } from './helpers.js';
import { seedClubs } from '../src/seed/clubs.seed.js';
import { UsersService } from '../src/users/users.service.js';
import type { UserDocument } from '../src/users/user.schema.js';

describe('seed: clubs', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); });

  it('seeds the 180 club, a verifiable SK-180-0427, a review queue, a club manager and a legal entity — idempotently', async () => {
    const admin = (await t.app.get(UsersService).findByMobile('09120000000')) as UserDocument;
    await seedClubs(t.app, admin);
    await seedClubs(t.app, admin);

    const clubs = await t.http().get('/api/v1/professional-clubs').expect(200);
    expect(clubs.body).toEqual([expect.objectContaining({ slug: '180', fee: 490000 }), expect.objectContaining({ slug: 'rupayi' })]);
    const { token: adminToken } = await login(t, '09120000000', 'Admin@1234');
    const tpl = await t.http().get('/api/v1/admin/certificate-templates').set(auth(adminToken)).expect(200);
    expect(tpl.body).toHaveLength(1);
    expect(tpl.body[0].indicators.map((i: { key: string }) => i.key)).toEqual(['juggles', 'camera_angle']);

    // the demo holder has a national id, so her number follows the standard SITE-CLUB-NATIONALID-YEAR format
    const cert = await t.mongo.collection('certificates').findOne({ holderName: 'سارا محمدی' });
    expect(cert!.code).toMatch(/^SK-180-\d{10}-\d{4}$/);
    const v = await t.http().get(`/api/v1/verify/${cert!.code}`).expect(200);
    expect(v.body).toMatchObject({ valid: true, holderName: 'سارا محمدی', discipline: 'تکواندو' });

    const { token } = await login(t, '09120000000', 'Admin@1234');
    const queue = await t.http().get('/api/v1/admin/club-memberships?status=under_review').set(auth(token)).expect(200);
    expect(queue.body.total).toBe(1);

    const mgr = (await login(t, '09120000026', 'Seko@1234')).token;
    const profile = await t.http().get('/api/v1/club/profile').set(auth(mgr)).expect(200);
    expect(profile.body).toMatchObject({ provinceId: 'fars', coachCount: 1 });

    const org = (await login(t, '09120000027', 'Seko@1234')).token;
    const sum = await t.http().get('/api/v1/org/summary').set(auth(org)).expect(200);
    expect(sum.body).toMatchObject({ provinceId: 'fars', clubCount: 1, coachCount: 1 });
  });
});
