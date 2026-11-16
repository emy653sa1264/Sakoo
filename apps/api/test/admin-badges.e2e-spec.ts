import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser } from './helpers.js';

describe('admin badge counts (GET /admin/registrations/stats)', () => {
  let t: TestApp;
  let admin: string;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
  });

  it('includes pending withdrawals and the number of reviews this week', async () => {
    const uid = new Types.ObjectId();
    const now = new Date();
    const w = (status: string) => ({ userId: uid, amount: 60_000, sheba: 'x', accountHolder: 'x', status, createdAt: now });
    await t.mongo.collection('withdrawals').insertMany([w('pending'), w('pending'), w('approved')]);
    const a = (status: string, decidedAt?: Date) => ({
      userId: uid, role: 'coach', status, open: false, trackingCode: `T${Math.random()}`, data: {}, searchName: 'x', items: [], history: [],
      submittedAt: new Date(now.getTime() - 1000), ...(decidedAt ? { decidedAt } : {}), createdAt: now, updatedAt: now,
    });
    // Decided seconds after submission: the average rounds to 0 minutes but reviews did happen.
    await t.mongo.collection('applications').insertMany([a('approved', now), a('rejected', now), a('pending')]);

    const res = await t.http().get('/api/v1/admin/registrations/stats').set(auth(admin)).expect(200);
    expect(res.body).toMatchObject({ pendingWithdrawals: 2, approvedToday: 1, reviewedThisWeek: 2, pending: 1 });
  });

  it('stays super-admin only', async () => {
    const user = await newUser(t, '09120000701');
    await t.http().get('/api/v1/admin/registrations/stats').set(auth(user)).expect(403);
  });
});
