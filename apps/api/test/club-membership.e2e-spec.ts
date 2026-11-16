import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser, uploadFile } from './helpers.js';
import { createProClub, memberUnderReview, payOnMockGateway, uploadVideo } from './club-helpers.js';

const M = '/api/v1/professional-clubs/180/membership';

describe('professional club membership', () => {
  let t: TestApp;
  let admin: string;
  let user: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    await createProClub(t, admin);
    user = await newUser(t, '09121111111');
  });

  it('a non-member sees not_registered; anonymous gets 401', async () => {
    const r = await t.http().get(M).set(auth(user)).expect(200);
    expect(r.body).toEqual({ status: 'not_registered' });
    await t.http().get(M).expect(401);
  });

  it('full happy path: register → pay → video → under_review with a due date', async () => {
    const reg = await t.http().post(M).set(auth(user)).send({ disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' }).expect(201);
    expect(reg.body).toMatchObject({ status: 'registered', disciplineId: 'taekwondo', disciplineName: 'تکواندو', holderName: 'سارا محمدی' });

    const pay = await t.http().post(`${M}/payment`).set(auth(user)).expect(201);
    expect(pay.body).toMatchObject({ amount: 490000, status: 'payment_pending' });
    expect(pay.body.trackId).toBeTruthy();
    expect(pay.body.payUrl).toBe(`/api/v1/payments/mock-gateway/${pay.body.trackId}`);
    expect(pay.body.redirectUrl).toBe(pay.body.payUrl);
    expect(pay.body.paymentId).toBeTruthy();
    await payOnMockGateway(t, pay.body.trackId);

    const ver = await t.http().post(`${M}/payment/verify`).set(auth(user)).send({ trackId: pay.body.trackId }).expect(200);
    expect(ver.body.status).toBe('video_pending');
    expect(ver.body.payment).toMatchObject({ amount: 490000, status: 'paid' });
    expect(ver.body.history.map((h: { status: string }) => h.status)).toEqual([
      'registered', 'payment_pending', 'payment_completed', 'video_pending',
    ]);

    const fileId = await uploadVideo(t, user);
    const vid = await t.http().post(`${M}/video`).set(auth(user)).send({ fileId }).expect(200);
    expect(vid.body.status).toBe('under_review');
    expect(vid.body.video).toMatchObject({ fileId });
    const due = new Date(vid.body.reviewDueAt).getTime() - Date.now();
    expect(due).toBeGreaterThan(6.9 * 86_400_000);
    expect(due).toBeLessThan(7.1 * 86_400_000);

    const mine = await t.http().get(M).set(auth(user)).expect(200);
    expect(mine.body.status).toBe('under_review');
  });

  it('names are required when the account has none', async () => {
    const r = await t.http().post(M).set(auth(user)).send({ disciplineId: 'taekwondo' }).expect(400);
    expect(r.body.code).toBe('NAME_REQUIRED');
  });

  it('unknown discipline → 400; unknown club → 404; double join → 409', async () => {
    const a = await t.http().post(M).set(auth(user)).send({ disciplineId: 'chess', firstName: 'سارا', lastName: 'محمدی' }).expect(400);
    expect(a.body.code).toBe('INVALID_DISCIPLINE');
    await t.http().post('/api/v1/professional-clubs/nope/membership').set(auth(user)).send({ disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' }).expect(404);
    await t.http().post(M).set(auth(user)).send({ disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' }).expect(201);
    const c = await t.http().post(M).set(auth(user)).send({ disciplineId: 'taekwondo' }).expect(409);
    expect(c.body.code).toBe('ALREADY_MEMBER');
  });

  it('a video cannot be submitted before payment', async () => {
    await t.http().post(M).set(auth(user)).send({ disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' }).expect(201);
    const fileId = await uploadVideo(t, user);
    const r = await t.http().post(`${M}/video`).set(auth(user)).send({ fileId }).expect(409);
    expect(r.body.code).toBe('INVALID_CLUB_STATUS');
  });

  it('a failed payment keeps payment_pending and can be retried', async () => {
    await t.http().post(M).set(auth(user)).send({ disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' }).expect(201);
    const pay = await t.http().post(`${M}/payment`).set(auth(user)).expect(201);
    await payOnMockGateway(t, pay.body.trackId, false);
    const r = await t.http().post(`${M}/payment/verify`).set(auth(user)).send({ trackId: pay.body.trackId }).expect(402);
    expect(r.body.code).toBe('PAYMENT_FAILED');
    expect((await t.http().get(M).set(auth(user)).expect(200)).body.status).toBe('payment_pending');
    const again = await t.http().post(`${M}/payment`).set(auth(user)).expect(201);
    expect(again.body.trackId).not.toBe(pay.body.trackId);
    await payOnMockGateway(t, again.body.trackId);
    await t.http().post(`${M}/payment/verify`).set(auth(user)).send({ trackId: again.body.trackId }).expect(200);
  });

  it('verifying a foreign track id → 400 PAYMENT_MISMATCH; verify is idempotent once paid', async () => {
    await t.http().post(M).set(auth(user)).send({ disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' }).expect(201);
    const pay = await t.http().post(`${M}/payment`).set(auth(user)).expect(201);
    const r = await t.http().post(`${M}/payment/verify`).set(auth(user)).send({ trackId: 'mock-other' }).expect(400);
    expect(r.body.code).toBe('PAYMENT_MISMATCH');
    await payOnMockGateway(t, pay.body.trackId);
    await t.http().post(`${M}/payment/verify`).set(auth(user)).send({ trackId: pay.body.trackId }).expect(200);
    const again = await t.http().post(`${M}/payment/verify`).set(auth(user)).send({ trackId: pay.body.trackId }).expect(200);
    expect(again.body.status).toBe('video_pending');
    const p = await t.http().post(`${M}/payment`).set(auth(user)).expect(409);
    expect(p.body.code).toBe('INVALID_CLUB_STATUS');
  });

  it('the gateway callback alone advances the membership (club_fee handler on PaymentsService)', async () => {
    await t.http().post(M).set(auth(user)).send({ disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' }).expect(201);
    const pay = await t.http().post(`${M}/payment`).set(auth(user)).expect(201);
    const callback = await payOnMockGateway(t, pay.body.trackId);
    const res = await t.http().get(callback).expect(302);
    expect(res.headers.location).toBe(`http://localhost:5173/payments/result?paymentId=${pay.body.paymentId}&status=paid&purpose=club_fee&club=180`);
    await t.http().get(callback).expect(302);
    const m = (await t.http().get(M).set(auth(user)).expect(200)).body;
    expect(m.status).toBe('video_pending');
    expect(m.payment).toMatchObject({ amount: 490000, status: 'paid', trackId: pay.body.trackId });
    expect(m.payment.refNumber).toBeTruthy();
    expect(m.history.map((h: { status: string }) => h.status)).toEqual(['registered', 'payment_pending', 'payment_completed', 'video_pending']);
    const p = (await t.http().get(`/api/v1/payments/${pay.body.paymentId}`).set(auth(user)).expect(200)).body;
    expect(p).toMatchObject({ purpose: 'club_fee', status: 'paid', amount: 490000, refId: m.id });
  });

  it('verify without paying at the gateway → 402 and the membership stays payment_pending', async () => {
    await t.http().post(M).set(auth(user)).send({ disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' }).expect(201);
    const pay = await t.http().post(`${M}/payment`).set(auth(user)).expect(201);
    const r = await t.http().post(`${M}/payment/verify`).set(auth(user)).send({ trackId: pay.body.trackId }).expect(402);
    expect(r.body.code).toBe('PAYMENT_FAILED');
    expect((await t.http().get(M).set(auth(user)).expect(200)).body.status).toBe('payment_pending');
  });

  it('paying an abandoned attempt does not advance the membership; that money goes to the wallet', async () => {
    await t.http().post(M).set(auth(user)).send({ disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' }).expect(201);
    const first = await t.http().post(`${M}/payment`).set(auth(user)).expect(201);
    const second = await t.http().post(`${M}/payment`).set(auth(user)).expect(201);
    await t.http().get(await payOnMockGateway(t, first.body.trackId)).expect(302);
    const m = (await t.http().get(M).set(auth(user)).expect(200)).body;
    expect(m.status).toBe('payment_pending');
    expect(m.payment.trackId).toBe(second.body.trackId);
    expect((await t.http().get('/api/v1/wallet').set(auth(user)).expect(200)).body.balance).toBe(490000);
  });

  it('a free club skips the gateway', async () => {
    await createProClub(t, admin, { slug: 'free', certificatePrefix: 'SK-FR', fee: 0 });
    const F = '/api/v1/professional-clubs/free/membership';
    await t.http().post(F).set(auth(user)).send({ disciplineId: 'wushu', firstName: 'سارا', lastName: 'محمدی' }).expect(201);
    const r = await t.http().post(`${F}/payment`).set(auth(user)).expect(201);
    expect(r.body.status).toBe('video_pending');
  });

  it('video must be the member’s own video file', async () => {
    await t.http().post(M).set(auth(user)).send({ disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' }).expect(201);
    const pay = await t.http().post(`${M}/payment`).set(auth(user)).expect(201);
    await payOnMockGateway(t, pay.body.trackId);
    await t.http().post(`${M}/payment/verify`).set(auth(user)).send({ trackId: pay.body.trackId }).expect(200);
    const photo = await uploadFile(t, user, 'photo');
    const a = await t.http().post(`${M}/video`).set(auth(user)).send({ fileId: photo }).expect(400);
    expect(a.body.code).toBe('VIDEO_REQUIRED');
    const other = await newUser(t, '09122222222');
    const foreign = await uploadVideo(t, other);
    const b = await t.http().post(`${M}/video`).set(auth(user)).send({ fileId: foreign }).expect(400);
    expect(b.body.code).toBe('VIDEO_REQUIRED');
  });
});

describe('club review and certificates', () => {
  let t: TestApp;
  let admin: string;
  let user: string;
  let membershipId: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    await createProClub(t, admin);
    user = await newUser(t, '09121111111');
    membershipId = (await memberUnderReview(t, user)).id;
  });

  const review = (body: unknown, id = membershipId, tk = admin) =>
    t.http().post(`/api/v1/admin/club-memberships/${id}/review`).set(auth(tk)).send(body as object);
  const issue = (id = membershipId, tk = admin) => t.http().post(`/api/v1/admin/club-memberships/${id}/certificate`).set(auth(tk));

  it('admin lists submissions under review with the video and member', async () => {
    const r = await t.http().get('/api/v1/admin/club-memberships?status=under_review').set(auth(admin)).expect(200);
    expect(r.body.total).toBe(1);
    expect(r.body.items[0]).toMatchObject({ id: membershipId, status: 'under_review', holderName: 'سارا محمدی', clubSlug: '180' });
    const d = await t.http().get(`/api/v1/admin/club-memberships/${membershipId}`).set(auth(admin)).expect(200);
    expect(d.body).toMatchObject({ mobile: '09121111111', videoFile: { kind: 'video', mime: 'video/mp4' } });
  });

  it('approve with scores → approved; issuing a certificate → certificate_issued with SK-180-0001', async () => {
    const a = await review({ decision: 'approve', scores: { angle: 9, stability: 8, unassisted: 10 }, feedback: 'اجرای بسیار تمیز' }).expect(200);
    expect(a.body.status).toBe('approved');
    expect(a.body.review).toMatchObject({ decision: 'approve', scores: { angle: 9, stability: 8, unassisted: 10 } });
    const c = await issue().expect(201);
    expect(c.body).toMatchObject({
      code: 'SK-180-0001', status: 'active', holderName: 'سارا محمدی', clubTitle: 'کلوب ۱۸۰ درجه‌ای‌ها',
      discipline: 'تکواندو', level: 'اسپلیت کامل ۱۸۰ درجه',
      qrPayload: 'http://localhost:5173/verify-certificate/SK-180-0001',
    });
    const mine = await t.http().get(M).set(auth(user)).expect(200);
    expect(mine.body).toMatchObject({ status: 'certificate_issued', certificateCode: 'SK-180-0001' });
    const issuedTwice = await issue().expect(409);
    expect(issuedTwice.body.code).toBe('INVALID_CLUB_STATUS');
  });

  it('serials are sequential and unique per prefix', async () => {
    const other = await newUser(t, '09122222222');
    const second = (await memberUnderReview(t, other)).id;
    await review({ decision: 'approve' }).expect(200);
    await review({ decision: 'approve' }, second).expect(200);
    const [a, b] = await Promise.all([issue().expect(201), issue(second).expect(201)]);
    expect(new Set([a.body.code, b.body.code])).toEqual(new Set(['SK-180-0001', 'SK-180-0002']));
  });

  it('a certificate cannot be issued before approval', async () => {
    const r = await issue().expect(409);
    expect(r.body.code).toBe('INVALID_CLUB_STATUS');
  });

  it('reject requires feedback; rejection is shown to the member and they may re-register', async () => {
    const bad = await review({ decision: 'reject' }).expect(400);
    expect(bad.body.code).toBe('VALIDATION_ERROR');
    await review({ decision: 'reject', feedback: 'زاویه کمتر از ۱۸۰ درجه است.' }).expect(200);
    const mine = await t.http().get(M).set(auth(user)).expect(200);
    expect(mine.body).toMatchObject({ status: 'rejected', review: { decision: 'reject', feedback: 'زاویه کمتر از ۱۸۰ درجه است.' } });
    const again = await t.http().post(M).set(auth(user)).send({ disciplineId: 'wushu' }).expect(201);
    expect(again.body).toMatchObject({ status: 'registered', disciplineId: 'wushu' });
    expect(again.body.payment).toBeUndefined();
  });

  it('correction → member re-uploads without paying again → under_review', async () => {
    await review({ decision: 'correction', feedback: 'دوربین را ثابت و در ارتفاع لگن قرار دهید.' }).expect(200);
    expect((await t.http().get(M).set(auth(user)).expect(200)).body.status).toBe('correction_required');
    const fileId = await uploadVideo(t, user);
    const r = await t.http().post(`${M}/video`).set(auth(user)).send({ fileId }).expect(200);
    expect(r.body.status).toBe('under_review');
    expect(r.body.submissionCount).toBe(2);
  });

  it('reviewing twice → 409; unknown id → 404', async () => {
    await review({ decision: 'approve' }).expect(200);
    const r = await review({ decision: 'reject', feedback: 'دوباره بررسی شد و رد است.' }).expect(409);
    expect(r.body.code).toBe('INVALID_CLUB_STATUS');
    await review({ decision: 'approve' }, '000000000000000000000000').expect(404);
  });

  it('members cannot review, issue or list', async () => {
    await review({ decision: 'approve' }, membershipId, user).expect(403);
    await issue(membershipId, user).expect(403);
    await t.http().get('/api/v1/admin/club-memberships').set(auth(user)).expect(403);
  });

  describe('verification and certificate access', () => {
    let code: string;
    beforeEach(async () => {
      await review({ decision: 'approve' }).expect(200);
      code = (await issue().expect(201)).body.code;
    });

    it('anyone can verify by code without signing in; private data is never exposed', async () => {
      const r = await t.http().get(`/api/v1/verify/${code}`).expect(200);
      expect(r.body).toEqual({
        valid: true, code: 'SK-180-0001', status: 'active', holderName: 'سارا محمدی', clubTitle: 'کلوب ۱۸۰ درجه‌ای‌ها',
        discipline: 'تکواندو', level: 'اسپلیت کامل ۱۸۰ درجه', issuedAt: expect.any(String),
      });
      expect(JSON.stringify(r.body)).not.toContain('0912');
    });

    it('verification accepts lowercase and Persian digits', async () => {
      const r = await t.http().get(`/api/v1/verify/${encodeURIComponent('sk-۱۸۰-۰۰۰۱')}`).expect(200);
      expect(r.body.code).toBe('SK-180-0001');
    });

    it('unknown or malformed code → 404 CERTIFICATE_NOT_FOUND', async () => {
      const a = await t.http().get('/api/v1/verify/SK-180-9999').expect(404);
      expect(a.body.code).toBe('CERTIFICATE_NOT_FOUND');
      await t.http().get('/api/v1/verify/garbage').expect(404);
    });

    it('holder lists own certificates; others cannot read it; admin can', async () => {
      const mine = await t.http().get('/api/v1/me/certificates').set(auth(user)).expect(200);
      expect(mine.body).toHaveLength(1);
      expect(mine.body[0]).toMatchObject({ code, qrPayload: `http://localhost:5173/verify-certificate/${code}` });
      await t.http().get(`/api/v1/certificates/${code}`).set(auth(user)).expect(200);
      const stranger = await newUser(t, '09123333333');
      expect((await t.http().get('/api/v1/me/certificates').set(auth(stranger)).expect(200)).body).toEqual([]);
      await t.http().get(`/api/v1/certificates/${code}`).set(auth(stranger)).expect(403);
      await t.http().get(`/api/v1/certificates/${code}`).set(auth(admin)).expect(200);
      await t.http().get('/api/v1/me/certificates').expect(401);
    });

    it('admin revokes; verify then reports invalid', async () => {
      const bad = await t.http().post(`/api/v1/admin/certificates/${code}/revoke`).set(auth(admin)).send({ reason: 'کوتاه' }).expect(400);
      expect(bad.body.code).toBe('VALIDATION_ERROR');
      await t.http().post(`/api/v1/admin/certificates/${code}/revoke`).set(auth(user)).send({ reason: 'ویدیو متعلق به شخص دیگری بود.' }).expect(403);
      await t.http().post(`/api/v1/admin/certificates/${code}/revoke`).set(auth(admin)).send({ reason: 'ویدیو متعلق به شخص دیگری بود.' }).expect(200);
      const r = await t.http().get(`/api/v1/verify/${code}`).expect(200);
      expect(r.body).toMatchObject({ valid: false, status: 'revoked' });
    });
  });
});
