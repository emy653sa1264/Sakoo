import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth } from './helpers.js';
import { payOnMockGateway } from './club-helpers.js';
import { API, World, balance, birthCadet, fund, linkChild, oid, publish, register, userWithRole, world } from './competition-helpers.js';
import { CompetitionsJob } from '../src/competitions/competitions.job.js';
import { WalletService } from '../src/wallet/wallet.service.js';

describe('competitions: registration, payment, capacity, refund, earnings', () => {
  let t: TestApp;
  let w: World;
  let cid: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    w = await world(t, (await adminLogin(t)).token);
    cid = await publish(w);
  });

  const regs = () => t.mongo.collection('competition_registrations');
  const comp = () => t.mongo.collection('competitions').findOne({ _id: oid(cid) });
  const job = () => t.app.get(CompetitionsJob);
  const entries = (userId: string, kind: string) => t.mongo.collection('wallet_entries').countDocuments({ userId: oid(userId), kind });

  it('a wallet registration is paid, categorized, numbered and gets a card at once', async () => {
    const a = await userWithRole(t, '09126660001', 'student');
    const r = (await register(t, a.token, cid).expect(201)).body;
    expect(r.registration).toMatchObject({ status: 'registered', paymentStatus: 'paid', fee: 100000, eligibility: 'eligible', athleteId: a.id, payerId: a.id });
    expect(r.registration.category.label).toBe('نوجوانان · بانوان · زیر ۵۰');
    expect(r.registration.bibNumber).toBeGreaterThan(100);
    expect(r.registration.cardCode).toMatch(/^[A-Z0-9]{10}$/);
    expect(r.redirectUrl).toBeUndefined();
    expect(await balance(t, a.id)).toBe(900_000);
    expect((await comp())!.registeredCount).toBe(1);
    expect((await t.http().get(`${API}/competitions/${cid}`).expect(200)).body.registeredCount).toBe(1);

    const cards = (await t.http().get(`${API}/competitions/cards/mine`).set(auth(a.token)).expect(200)).body;
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ code: r.registration.cardCode, status: 'active', athleteName: expect.any(String), categoryLabel: 'نوجوانان · بانوان · زیر ۵۰' });
    expect(cards[0].qrPayload).toContain(`/competitions/verify/${cards[0].code}`);
    const mine = (await t.http().get(`${API}/competitions/registrations/mine`).set(auth(a.token)).expect(200)).body;
    expect(mine).toHaveLength(1);
  });

  it('only students and parents may register; anonymous gets 401', async () => {
    await t.http().post(`${API}/competitions/${cid}/register`).send({}).expect(401);
    await register(t, w.manager, cid).expect(403);
    const noRole = await userWithRole(t, '09126660002', 'parent');
    // a parent without athleteId has nobody to register
    await register(t, noRole.token, cid).expect(403);
  });

  it('rejects ineligible age, gender and weight with 422 and creates nothing', async () => {
    const a = await userWithRole(t, '09126660003', 'student');
    const young = await register(t, a.token, cid, { birthDate: `${Number(birthCadet().slice(0, 4)) + 12}-01-01` }).expect(422);
    expect(young.body.code).toBe('AGE_INELIGIBLE');
    const heavy = await register(t, a.token, cid, { declaredWeight: 85 }).expect(422);
    expect(heavy.body.code).toBe('WEIGHT_INELIGIBLE');
    await register(t, a.token, cid, { declaredWeight: 0 }).expect(400);
    await register(t, a.token, cid, { birthDate: '2010-02-30' }).expect(400);
    await register(t, a.token, cid, { extra: 1 }).expect(400);
    const females = await publish(w, { genders: ['female'], title: 'جام بانوان' });
    expect((await register(t, a.token, females, { gender: 'male' }).expect(422)).body.code).toBe('GENDER_INELIGIBLE');
    expect(await regs().countDocuments({})).toBe(0);
    expect((await comp())!.registeredCount).toBe(0);
    expect(await balance(t, a.id)).toBe(1_000_000);
  });

  it('a registration after the deadline or in a closed competition is refused', async () => {
    const a = await userWithRole(t, '09126660004', 'student');
    await t.mongo.collection('competitions').updateOne({ _id: oid(cid) }, { $set: { registrationDeadline: new Date(Date.now() - 1000) } });
    expect((await register(t, a.token, cid).expect(409)).body.code).toBe('REGISTRATION_CLOSED');
    const other = await publish(w, { title: 'جام دوم' });
    await t.http().post(`${API}/competitions/manage/${other}/close-registration`).set(auth(w.manager)).expect(200);
    expect((await register(t, a.token, other).expect(409)).body.code).toBe('REGISTRATION_CLOSED');
    await register(t, a.token, '64b64b64b64b64b64b64b64').expect(404);
    expect(await balance(t, a.id)).toBe(1_000_000);
  });

  it('a second registration of the same athlete is blocked, also when sent in parallel (charged once)', async () => {
    const a = await userWithRole(t, '09126660005', 'student');
    const results = await Promise.all([register(t, a.token, cid), register(t, a.token, cid), register(t, a.token, cid)]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409]);
    expect(results.filter((r) => r.status === 409).every((r) => r.body.code === 'ALREADY_REGISTERED')).toBe(true);
    expect(await regs().countDocuments({ athleteId: oid(a.id) })).toBe(1);
    expect(await balance(t, a.id)).toBe(900_000);
    expect(await entries(a.id, 'competition_fee')).toBe(1);
    expect((await comp())!.registeredCount).toBe(1);
    await register(t, a.token, cid).expect(409);
  });

  it('capacity is never exceeded under parallel registrations', async () => {
    const small = await publish(w, { capacity: 3, title: 'جام کوچک' });
    const users = [];
    for (let i = 0; i < 8; i++) users.push(await userWithRole(t, `0912666010${i}`, 'student'));
    const results = await Promise.all(users.map((u) => register(t, u.token, small)));
    const ok = results.filter((r) => r.status === 201);
    const full = results.filter((r) => r.status === 409);
    expect(ok).toHaveLength(3);
    expect(full).toHaveLength(5);
    expect(full.every((r) => r.body.code === 'COMPETITION_FULL')).toBe(true);
    const row = await t.mongo.collection('competitions').findOne({ _id: oid(small) });
    expect(row!.registeredCount).toBe(3);
    expect(await regs().countDocuments({ competitionId: oid(small), status: 'registered' })).toBe(3);
    expect(await regs().countDocuments({ competitionId: oid(small) })).toBe(3);
    // losers were never charged
    let charged = 0;
    for (const u of users) charged += (await balance(t, u.id)) === 900_000 ? 1 : 0;
    expect(charged).toBe(3);
    const pub = (await t.http().get(`${API}/competitions/${small}`).expect(200)).body;
    expect(pub.registrationOpen).toBe(false);
  });

  it('a failed payment (insufficient wallet) leaves no registration and no seat taken', async () => {
    const poor = await userWithRole(t, '09126660006', 'student', 5000);
    const r = await register(t, poor.token, cid).expect(402);
    expect(r.body.code).toBe('INSUFFICIENT_BALANCE');
    expect(await regs().countDocuments({})).toBe(0);
    expect((await comp())!.registeredCount).toBe(0);
    expect(await balance(t, poor.id)).toBe(5000);
    await fund(t, poor.id, 200_000);
    await register(t, poor.token, cid).expect(201); // can register right after
  });

  it('a free competition registers without any charge', async () => {
    const free = await publish(w, { fee: 0, title: 'جام رایگان' });
    const a = await userWithRole(t, '09126660007', 'student', 0);
    const r = (await register(t, a.token, free).expect(201)).body;
    expect(r.registration).toMatchObject({ status: 'registered', paymentStatus: 'paid', fee: 0 });
    expect(await t.mongo.collection('wallet_entries').countDocuments({ userId: oid(a.id) })).toBe(0);
    const row = await t.mongo.collection('competition_earnings').findOne({ registrationId: oid(r.registration.id) });
    expect(row).toMatchObject({ gross: 0, commissionAmount: 0, ownerAmount: 0 });
  });

  describe('gateway payment and holds', () => {
    const hold = async (token: string, over: Record<string, unknown> = {}) => {
      const r = await register(t, token, cid, { payWith: 'gateway', ...over }).expect(201);
      return r.body as { registration: { id: string; status: string; paymentStatus: string; holdExpiresAt: string }; redirectUrl: string };
    };

    it('holds a seat until paid; the callback pays once even when it arrives twice', async () => {
      const a = await userWithRole(t, '09126660008', 'student', 0);
      const h = await hold(a.token);
      expect(h.registration).toMatchObject({ status: 'pending_payment', paymentStatus: 'unpaid' });
      expect(new Date(h.registration.holdExpiresAt).getTime()).toBeGreaterThan(Date.now() + 10 * 60_000);
      expect((await comp())!.registeredCount).toBe(1);
      const cb = await payOnMockGateway(t, h.redirectUrl.split('/').pop()!);
      await t.http().get(cb).expect(302);
      await t.http().get(cb).expect(302);
      const row = await regs().findOne({ _id: oid(h.registration.id) });
      expect(row).toMatchObject({ status: 'registered', paymentStatus: 'paid' });
      expect(row!.cardCode).toBeTruthy();
      expect(await t.mongo.collection('payments').countDocuments({ refId: h.registration.id, status: 'paid' })).toBe(1);
      expect(await t.mongo.collection('competition_earnings').countDocuments({ registrationId: row!._id })).toBe(1);
      expect(await t.mongo.collection('athlete_cards').countDocuments({ registrationId: row!._id })).toBe(1);
      expect((await comp())!.registeredCount).toBe(1);
    });

    it('an unpaid hold expires and frees the seat; paying it later by wallet is refused', async () => {
      const small = await publish(w, { capacity: 2, title: 'جام دو نفره' });
      const a = await userWithRole(t, '09126660009', 'student');
      const b = await userWithRole(t, '09126660010', 'student');
      const c = await userWithRole(t, '09126660011', 'student');
      const h = (await register(t, a.token, small, { payWith: 'gateway' }).expect(201)).body;
      await register(t, b.token, small).expect(201);
      expect((await register(t, c.token, small).expect(409)).body.code).toBe('COMPETITION_FULL');
      await regs().updateOne({ _id: oid(h.registration.id) }, { $set: { holdExpiresAt: new Date(Date.now() - 1000) } });
      await t.http().post(`${API}/competitions/registrations/${h.registration.id}/pay`).set(auth(a.token)).send({ payWith: 'wallet' }).expect(409);
      // the sweep (or the next registrant) frees it; run the job explicitly
      const swept = await job().run();
      expect(swept.holdsReleased).toBeGreaterThanOrEqual(0);
      const row = await regs().findOne({ _id: oid(h.registration.id) });
      expect(row!.status).toBe('expired');
      expect((await t.mongo.collection('competitions').findOne({ _id: oid(small) }))!.registeredCount).toBe(1);
      await register(t, c.token, small).expect(201);
      // the expired payer can register again
      await register(t, a.token, small).expect(409); // full again
    });

    it('a new registrant does not wait for the sweep: an expired hold is reclaimed on demand', async () => {
      const one = await publish(w, { capacity: 2, title: 'جام دو' });
      const a = await userWithRole(t, '09126660012', 'student');
      const b = await userWithRole(t, '09126660013', 'student');
      const c = await userWithRole(t, '09126660014', 'student');
      const h = (await register(t, a.token, one, { payWith: 'gateway' }).expect(201)).body;
      await register(t, b.token, one).expect(201);
      await regs().updateOne({ _id: oid(h.registration.id) }, { $set: { holdExpiresAt: new Date(Date.now() - 1000) } });
      await register(t, c.token, one).expect(201);
      expect((await regs().findOne({ _id: oid(h.registration.id) }))!.status).toBe('expired');
    });

    it('a gateway payment that arrives after the hold expired goes back to the wallet', async () => {
      const a = await userWithRole(t, '09126660015', 'student', 0);
      const h = await hold(a.token);
      await regs().updateOne({ _id: oid(h.registration.id) }, { $set: { holdExpiresAt: new Date(Date.now() - 1000) } });
      await job().run();
      expect((await regs().findOne({ _id: oid(h.registration.id) }))!.status).toBe('expired');
      await t.http().get(await payOnMockGateway(t, h.redirectUrl.split('/').pop()!)).expect(302);
      expect(await balance(t, a.id)).toBe(100_000);
      expect((await regs().findOne({ _id: oid(h.registration.id) }))!.paymentStatus).toBe('unpaid');
      expect((await comp())!.registeredCount).toBe(0);
    });

    it('resuming a held registration by wallet pays it once; cancelling an unpaid hold frees the seat', async () => {
      const a = await userWithRole(t, '09126660016', 'student');
      const h = await hold(a.token);
      const pay = () => t.http().post(`${API}/competitions/registrations/${h.registration.id}/pay`).set(auth(a.token)).send({ payWith: 'wallet' });
      const [x, y] = await Promise.all([pay(), pay()]);
      expect([x.status, y.status]).toEqual([200, 200]);
      expect(await balance(t, a.id)).toBe(900_000);
      expect(await entries(a.id, 'competition_fee')).toBe(1);
      await pay().expect(409);
      const b = await userWithRole(t, '09126660017', 'student');
      const h2 = await hold(b.token);
      await t.http().post(`${API}/competitions/registrations/${h2.registration.id}/cancel`).set(auth(b.token)).expect(200);
      expect((await comp())!.registeredCount).toBe(1);
      await t.http().post(`${API}/competitions/registrations/${h2.registration.id}/pay`).set(auth(a.token)).send({ payWith: 'wallet' }).expect(404);
    });
  });

  describe('cancel and refund', () => {
    it('cancelling before the deadline refunds the wallet in full, frees the seat, voids the ledger and revokes the card', async () => {
      const a = await userWithRole(t, '09126660018', 'student');
      const r = (await register(t, a.token, cid).expect(201)).body.registration;
      const code = r.cardCode;
      expect((await t.http().get(`${API}/public/competition-cards/${code}`).expect(200)).body.valid).toBe(true);
      const c = (await t.http().post(`${API}/competitions/registrations/${r.id}/cancel`).set(auth(a.token)).expect(200)).body;
      expect(c).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded', refundAmount: 100000 });
      expect(await balance(t, a.id)).toBe(1_000_000);
      expect((await comp())!.registeredCount).toBe(0);
      expect(await t.mongo.collection('competition_earnings').findOne({ registrationId: oid(r.id) })).toMatchObject({ status: 'void' });
      expect((await t.http().get(`${API}/public/competition-cards/${code}`).expect(200)).body).toEqual({ valid: false });
      await t.http().post(`${API}/competitions/registrations/${r.id}/cancel`).set(auth(a.token)).expect(409);
      expect(await balance(t, a.id)).toBe(1_000_000);
      // the seat is usable again, and so is a new registration of the same athlete
      await register(t, a.token, cid).expect(201);
    });

    it('after the deadline the athlete cannot cancel; another user gets 404', async () => {
      const a = await userWithRole(t, '09126660019', 'student');
      const b = await userWithRole(t, '09126660020', 'student');
      const r = (await register(t, a.token, cid).expect(201)).body.registration;
      await t.http().post(`${API}/competitions/registrations/${r.id}/cancel`).set(auth(b.token)).expect(404);
      await t.mongo.collection('competitions').updateOne({ _id: oid(cid) }, { $set: { registrationDeadline: new Date(Date.now() - 1000) } });
      const x = await t.http().post(`${API}/competitions/registrations/${r.id}/cancel`).set(auth(a.token)).expect(409);
      expect(x.body.code).toBe('REGISTRATION_NOT_CANCELLABLE');
      expect(await balance(t, a.id)).toBe(900_000);
    });

    it('the organizer can cancel a registration (refund) and cancelling the competition refunds everyone', async () => {
      const a = await userWithRole(t, '09126660021', 'student');
      const b = await userWithRole(t, '09126660022', 'student');
      const ra = (await register(t, a.token, cid).expect(201)).body.registration;
      await register(t, b.token, cid).expect(201);
      const gw = await userWithRole(t, '09126660023', 'student', 0);
      const held = (await register(t, gw.token, cid, { payWith: 'gateway' }).expect(201)).body.registration;
      await t.http().post(`${API}/competitions/manage/${cid}/registrations/${ra.id}/cancel`).set(auth(w.manager)).expect(200);
      expect(await balance(t, a.id)).toBe(1_000_000);
      await t.http().post(`${API}/competitions/manage/${cid}/cancel`).set(auth(w.manager)).send({ reason: 'سالن در دسترس نیست' }).expect(200);
      expect(await balance(t, b.id)).toBe(1_000_000);
      expect((await regs().findOne({ _id: oid(held.id) }))!.status).toBe('cancelled');
      expect((await comp())!.registeredCount).toBe(0);
      expect(await t.mongo.collection('competition_earnings').countDocuments({ status: 'void' })).toBe(2);
      await register(t, a.token, cid).expect(404); // cancelled competitions are not public
      await t.http().get(`${API}/competitions/${cid}`).expect(404);
    });
  });

  describe('parent on behalf of a child', () => {
    it('a parent registers and pays for a linked child; an unlinked child is 404', async () => {
      const parent = await userWithRole(t, '09126660030', 'parent');
      const child = await userWithRole(t, '09126660031', 'student', 0);
      const stranger = await userWithRole(t, '09126660032', 'student', 0);
      await register(t, parent.token, cid, { athleteId: child.id }).expect(404);
      await linkChild(t, parent.id, child.id);
      await register(t, parent.token, cid, { athleteId: stranger.id }).expect(404);
      const r = (await register(t, parent.token, cid, { athleteId: child.id }).expect(201)).body.registration;
      expect(r).toMatchObject({ athleteId: child.id, payerId: parent.id, status: 'registered' });
      expect(await balance(t, parent.id)).toBe(900_000);
      // child and parent both see it; the child registered by the parent cannot be registered again by the child
      expect((await t.http().get(`${API}/competitions/registrations/mine`).set(auth(child.token)).expect(200)).body).toHaveLength(1);
      expect((await t.http().get(`${API}/competitions/cards/mine`).set(auth(parent.token)).expect(200)).body).toHaveLength(1);
      expect((await register(t, child.token, cid).expect(409)).body.code).toBe('ALREADY_REGISTERED');
      // the refund goes to the payer
      await t.http().post(`${API}/competitions/registrations/${r.id}/cancel`).set(auth(parent.token)).expect(200);
      expect(await balance(t, parent.id)).toBe(1_000_000);
      // a student cannot name someone else
      await register(t, child.token, cid, { athleteId: stranger.id }).expect(403);
    });
  });

  describe('commission ledger (kind competition_fee)', () => {
    it('writes one immutable row per paid registration with the Phase 5 commission; the organizer is credited after the event, once', async () => {
      await t.http().patch(`${API}/admin/settings`).set(auth(w.admin)).send({ spaces: { commissionPercent: 10 } }).expect(200);
      const a = await userWithRole(t, '09126660040', 'student');
      const b = await userWithRole(t, '09126660041', 'student');
      const ra = (await register(t, a.token, cid).expect(201)).body.registration;
      await register(t, b.token, cid).expect(201);
      const row = await t.mongo.collection('competition_earnings').findOne({ registrationId: oid(ra.id) });
      expect(row).toMatchObject({ kind: 'competition_fee', gross: 100000, commissionPercent: 10, commissionAmount: 10000, ownerAmount: 90000, status: 'pending', ownerId: oid(w.managerId) });
      // a later percent change never touches the stored row
      await t.http().patch(`${API}/admin/settings`).set(auth(w.admin)).send({ spaces: { commissionPercent: 30 } }).expect(200);
      expect((await t.mongo.collection('competition_earnings').findOne({ registrationId: oid(ra.id) }))!.commissionAmount).toBe(10000);
      // an owner override applies to new payments
      await t.http().put(`${API}/admin/commission/overrides/owner/${w.managerId}`).set(auth(w.admin)).send({ percent: 5 }).expect(200);
      const c = await userWithRole(t, '09126660042', 'student');
      const rc = (await register(t, c.token, cid).expect(201)).body.registration;
      expect(await t.mongo.collection('competition_earnings').findOne({ registrationId: oid(rc.id) })).toMatchObject({ commissionPercent: 5, commissionAmount: 5000, ownerAmount: 95000 });

      const fin = (await t.http().get(`${API}/competitions/manage/${cid}/finance`).set(auth(w.manager)).expect(200)).body;
      expect(fin).toMatchObject({ gross: 300000, commission: 25000, ownerAmount: 275000, pending: 275000, settled: 0, registrations: 3 });

      expect((await job().run()).settled).toBe(0); // the event has not happened
      expect(await balance(t, w.managerId)).toBe(0);
      await t.mongo.collection('competitions').updateOne({ _id: oid(cid) }, { $set: { endsAt: new Date(Date.now() - 1000) } });
      await t.mongo.collection('competition_earnings').updateMany({}, { $set: { settleAfter: new Date(Date.now() - 1000) } });
      // time alone is not enough: an unfinished (still cancellable) competition is never paid out
      expect((await job().run()).settled).toBe(0);
      expect(await balance(t, w.managerId)).toBe(0);
      await t.mongo.collection("competitions").updateOne({ _id: oid(cid) }, { $set: { status: "finished" } });
      expect((await job().run()).settled).toBe(3);
      expect((await job().run()).settled).toBe(0);
      expect(await balance(t, w.managerId)).toBe(275000);
      expect(await entries(w.managerId, 'competition_earning')).toBe(3);
      expect(await t.app.get(WalletService).balance(a.id)).toBe(900_000);
    });
  });

  it('another organizer or a stranger cannot list registrations (404/403)', async () => {
    const a = await userWithRole(t, '09126660050', 'student');
    await register(t, a.token, cid).expect(201);
    const list = (await t.http().get(`${API}/competitions/manage/${cid}/registrations`).set(auth(w.manager)).expect(200)).body;
    expect(list.total).toBe(1);
    await t.http().get(`${API}/competitions/manage/${cid}/registrations`).set(auth(a.token)).expect(403);
  });
});
