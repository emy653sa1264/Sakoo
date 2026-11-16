import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { makeCoach, eventually } from './training-helpers.js';
import { createProClub, memberUnderReview } from './club-helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { UsersService } from '../src/users/users.service.js';

type N = { type: string; title: string; body?: string; link?: string; data?: Record<string, unknown> };

describe('in-app notifications for clubs, certificates, withdrawals, orders and club invites', () => {
  let t: TestApp;
  let admin: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
  });

  const inbox = async (token: string): Promise<N[]> => (await t.http().get('/api/v1/notifications').set(auth(token)).expect(200)).body.items;
  const has = (token: string, type: string, match: (n: N) => boolean = () => true) =>
    eventually(async () => {
      const n = (await inbox(token)).find((x) => x.type === type && match(x));
      if (!n) throw new Error(`no ${type} notification`);
      return n;
    });

  it('club membership: payment confirmed, video queued for admins, approved, certificate issued', async () => {
    await createProClub(t, admin);
    await createUser(t, '09121500001');
    const user = (await login(t, '09121500001')).token;
    const m = await memberUnderReview(t, user);

    const paid = await has(user, 'club_membership_status', (n) => n.data?.status === 'video_pending');
    expect(paid).toMatchObject({ link: '/clubs/180', data: { clubSlug: '180', membershipId: m.id } });
    expect(paid.title).toContain('کلوب ۱۸۰ درجه‌ای‌ها');
    await has(admin, 'club_video_submitted', (n) => n.data?.membershipId === m.id);

    await t.http().post(`/api/v1/admin/club-memberships/${m.id}/review`).set(auth(admin)).send({ decision: 'approve', feedback: 'عالی' }).expect(200);
    await has(user, 'club_membership_status', (n) => n.data?.status === 'approved');

    const cert = await t.http().post(`/api/v1/admin/club-memberships/${m.id}/certificate`).set(auth(admin)).expect(201);
    const n = await has(user, 'club_certificate_issued');
    expect(n).toMatchObject({ link: `/certificates/${cert.body.code}`, data: { code: cert.body.code } });
    // the member's own actions (join, start payment, submit video) are not notified back to them
    expect((await inbox(user)).filter((x) => x.type === 'club_membership_status').map((x) => x.data?.status).sort()).toEqual(['approved', 'video_pending']);
  });

  it('club membership: correction and rejection carry the feedback', async () => {
    await createProClub(t, admin);
    await createUser(t, '09121500002');
    const user = (await login(t, '09121500002')).token;
    const m = await memberUnderReview(t, user);
    await t.http().post(`/api/v1/admin/club-memberships/${m.id}/review`).set(auth(admin)).send({ decision: 'correction', feedback: 'زاویهٔ دوربین را اصلاح کنید' }).expect(200);
    const n = await has(user, 'club_membership_status', (x) => x.data?.status === 'correction_required');
    expect(n.body).toContain('زاویهٔ دوربین را اصلاح کنید');
  });

  it('withdrawal approved / rejected', async () => {
    const u = await createUser(t, '09121500003');
    const user = (await login(t, '09121500003')).token;
    await t.app.get(WalletService).credit(u._id, 500_000, { kind: 'adjustment', description: 'شارژ', idempotencyKey: 'fund-w' });
    const req = (amount: number) =>
      t.http().post('/api/v1/wallet/withdrawals').set(auth(user)).send({ amount, sheba: 'IR062960000000100324200001', accountHolder: 'علی رضایی' }).expect(201);
    const a = (await req(100_000)).body;
    const b = (await req(200_000)).body;
    await t.http().post(`/api/v1/admin/withdrawals/${a.id}/approve`).set(auth(admin)).send({ bankRef: 'PAYA-1' }).expect(200);
    await t.http().post(`/api/v1/admin/withdrawals/${b.id}/reject`).set(auth(admin)).send({ reason: 'شماره شبا با نام صاحب حساب مطابقت ندارد.' }).expect(200);
    const ok = await has(user, 'withdrawal_decided', (n) => n.data?.withdrawalId === a.id);
    expect(ok).toMatchObject({ link: '/wallet', data: { status: 'approved', amount: 100_000 } });
    const no = await has(user, 'withdrawal_decided', (n) => n.data?.withdrawalId === b.id);
    expect(no.data?.status).toBe('rejected');
    expect(no.body).toContain('شماره شبا با نام صاحب حساب مطابقت ندارد.');
  });

  it('order status changes notify the buyer', async () => {
    const u = await createUser(t, '09121500004');
    const user = (await login(t, '09121500004')).token;
    await t.app.get(WalletService).credit(u._id, 5_000_000, { kind: 'adjustment', description: 'شارژ', idempotencyKey: 'fund-o' });
    const p = (await t.http().post('/api/v1/admin/shop/products').set(auth(admin))
      .send({ title: 'دوبوک', slug: 'dobok', description: 'دوبوک نخی', price: 1_000_000, category: 'لباس', stock: 5 }).expect(201)).body;
    const shipping = { fullName: 'سارا محمدی', mobile: '09121500004', provinceId: 'fars', cityId: 'fars-shiraz', address: 'شیراز، خیابان زند، پلاک ۴', postalCode: '7134567890' };
    const o = (await t.http().post('/api/v1/shop/orders').set(auth(user)).send({ items: [{ productId: p.id, qty: 1 }], payWith: 'wallet', shipping }).expect(201)).body.order;
    const paid = await has(user, 'order_status_changed', (n) => n.data?.status === 'paid');
    expect(paid).toMatchObject({ link: `/shop/orders/${o.id}`, data: { orderId: o.id, number: o.number } });
    await t.http().patch(`/api/v1/admin/shop/orders/${o.id}/status`).set(auth(admin)).send({ status: 'processing' }).expect(200);
    await has(user, 'order_status_changed', (n) => n.data?.status === 'processing');
  });

  it('a coach invited to a sport club is notified', async () => {
    const coach = await makeCoach(t, '09121500005', '7777');
    const mgr = await createUser(t, '09121500006');
    await t.app.get(UsersService).addOrUpdateRole(mgr._id, { role: 'club_manager', status: 'approved' }, { firstName: 'حمید', lastName: 'آرین' });
    const manager = (await login(t, '09121500006')).token;
    await t.http().put('/api/v1/club/profile').set(auth(manager)).send({
      name: 'باشگاه آرین', provinceId: 'fars', cityId: 'fars-shiraz', address: 'شیراز، بلوار چمران', phone: '07136200000', disciplines: ['taekwondo'],
    }).expect(200);
    await t.http().post('/api/v1/club/coaches').set(auth(manager)).send({ coachCode: '7777' }).expect(201);
    const n = await has(coach.token, 'club_invite');
    expect(n).toMatchObject({ link: '/coach/club-invites' });
    expect(n.body).toContain('باشگاه آرین');
  });
});
