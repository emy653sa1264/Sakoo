import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser } from './helpers.js';
import { createProClub, memberUnderReview, uploadVideo } from './club-helpers.js';

const M = '/api/v1/professional-clubs/180/membership';
const A = '/api/v1/admin';
const GOOD = { decision: 'approve', scores: { angle: 9, stability: 8, unassisted: 9 } };
const BAD = { decision: 'reject', feedback: 'زاویه کامل نیست و ویدیو ناکافی است.' };

describe('judges panel and student appeals (p28)', () => {
  let t: TestApp;
  let admin: string;
  let user: string;
  let judges: string[];
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    await createProClub(t, admin);
    user = await newUser(t, '09121111111');
    judges = [];
    for (const name of ['داور اول', 'داور دوم', 'داور سوم', 'داور چهارم']) {
      const r = await t.http().post(`${A}/club-judges`).set(auth(admin)).send({ name }).expect(201);
      judges.push(r.body.id);
    }
  });

  const assign = (id: string, ids = judges.slice(0, 3)) => t.http().put(`${A}/club-memberships/${id}/judges`).set(auth(admin)).send({ judgeIds: ids });
  const evaluate = (id: string, j: string, body: object) => t.http().post(`${A}/club-memberships/${id}/judges/${j}/evaluation`).set(auth(admin)).send(body);
  const approveEval = (id: string, j: string, body: object = { decision: 'approve' }) =>
    t.http().post(`${A}/club-memberships/${id}/judges/${j}/approval`).set(auth(admin)).send(body);
  const detail = async (id: string) => (await t.http().get(`${A}/club-memberships/${id}`).set(auth(admin)).expect(200)).body;

  async function panel(id: string, decisions: object[]) {
    await assign(id).expect(200);
    for (let i = 0; i < 3; i++) {
      await evaluate(id, judges[i]!, decisions[i]!).expect(200);
      await approveEval(id, judges[i]!).expect(200);
    }
  }
  async function rejected() {
    const m = await memberUnderReview(t, user);
    await panel(m.id, [BAD, BAD, GOOD]);
    return m.id;
  }

  describe('judges list', () => {
    it('admin creates, lists, renames and deactivates judges; others are refused', async () => {
      const list = await t.http().get(`${A}/club-judges`).set(auth(admin)).expect(200);
      expect(list.body.map((j: { name: string }) => j.name)).toEqual(['داور اول', 'داور دوم', 'داور سوم', 'داور چهارم']);
      const p = await t.http().patch(`${A}/club-judges/${judges[3]}`).set(auth(admin)).send({ name: 'داور پنجم', active: false }).expect(200);
      expect(p.body).toMatchObject({ name: 'داور پنجم', active: false });
      await t.http().post(`${A}/club-judges`).set(auth(admin)).send({ name: 'x' }).expect(400);
      await t.http().get(`${A}/club-judges`).set(auth(user)).expect(403);
    });
  });

  describe('judge percent', () => {
    it('by default the three judges share 30% of the paid club fee', async () => {
      const m = await memberUnderReview(t, user);
      await panel(m.id, [GOOD, GOOD, GOOD]);
      const d = await detail(m.id);
      const share = Math.floor(Math.floor((d.payment.amount * 30) / 100) / 3);
      expect(share).toBeGreaterThan(0);
      expect(d.judging.judges.map((j: { approval: { fee: number } }) => j.approval.fee)).toEqual([share, share, share]);
    });
  });

  describe('judge fees', () => {
    // flat fees apply only while the judges' percent is 0
    beforeEach(async () => { await t.http().patch(`${A}/settings`).set(auth(admin)).send({ revenue: { clubJudgesPercent: 0 } }).expect(200); });

    const balance = async (token: string) => (await t.http().get('/api/v1/wallet').set(auth(token)).expect(200)).body.balance as number;

    it('the default fee is an admin-only setting; a judge can override it and be linked to an account by mobile', async () => {
      expect((await t.http().get(`${A}/club-judge-settings`).set(auth(admin)).expect(200)).body).toEqual({ defaultFee: 0 });
      await t.http().patch(`${A}/club-judge-settings`).set(auth(admin)).send({ defaultFee: -1 }).expect(400);
      await t.http().patch(`${A}/club-judge-settings`).set(auth(user)).send({ defaultFee: 1000 }).expect(403);
      await t.http().patch(`${A}/club-judge-settings`).set(auth(admin)).send({ defaultFee: 50000 }).expect(200);
      const nobody = await t.http().patch(`${A}/club-judges/${judges[0]}`).set(auth(admin)).send({ mobile: '09129999999' }).expect(404);
      expect(nobody.body.code).toBe('USER_NOT_FOUND');
      await newUser(t, '09123333333');
      const p = await t.http().patch(`${A}/club-judges/${judges[0]}`).set(auth(admin)).send({ mobile: '09123333333', fee: 80000 }).expect(200);
      expect(p.body).toMatchObject({ mobile: '09123333333', fee: 80000, effectiveFee: 80000 });
      const list = (await t.http().get(`${A}/club-judges`).set(auth(admin)).expect(200)).body;
      expect(list[1]).toMatchObject({ effectiveFee: 50000 });
      expect(list[1].fee).toBeUndefined();
      const cleared = await t.http().patch(`${A}/club-judges/${judges[0]}`).set(auth(admin)).send({ fee: null }).expect(200);
      expect(cleared.body).toMatchObject({ effectiveFee: 50000 });
    });

    it('approving an evaluation records the fee and credits a linked judge once; rejected ones earn nothing', async () => {
      await t.http().patch(`${A}/club-judge-settings`).set(auth(admin)).send({ defaultFee: 50000 }).expect(200);
      const judgeUser = await newUser(t, '09123333333');
      await t.http().patch(`${A}/club-judges/${judges[0]}`).set(auth(admin)).send({ mobile: '09123333333', fee: 80000 }).expect(200);
      const m = await memberUnderReview(t, user);
      await assign(m.id).expect(200);
      await evaluate(m.id, judges[0]!, GOOD).expect(200);
      expect(await balance(judgeUser)).toBe(0);
      await approveEval(m.id, judges[0]!, { decision: 'reject', note: 'امتیازها با ویدیو سازگار نیست.' }).expect(200);
      expect(await balance(judgeUser)).toBe(0);
      await evaluate(m.id, judges[0]!, GOOD).expect(200);
      await approveEval(m.id, judges[0]!).expect(200);
      expect(await balance(judgeUser)).toBe(80000);
      const tx = (await t.http().get('/api/v1/wallet/transactions').set(auth(judgeUser)).expect(200)).body.items;
      expect(tx[0]).toMatchObject({ kind: 'judge_fee', amount: 80000 });
      expect(tx[0].description).toContain('کلوب ۱۸۰ درجه‌ای‌ها');
      // the unlinked judge's default fee is only recorded as owed
      await evaluate(m.id, judges[1]!, GOOD).expect(200);
      const r = await approveEval(m.id, judges[1]!).expect(200);
      expect(r.body.judging.judges[0].approval).toMatchObject({ status: 'approved', fee: 80000, feeStatus: 'paid' });
      expect(r.body.judging.judges[1].approval).toMatchObject({ status: 'approved', fee: 50000, feeStatus: 'owed' });
      expect(await balance(judgeUser)).toBe(80000);
      // approving twice cannot pay twice
      await approveEval(m.id, judges[0]!).expect(409);
      expect(await balance(judgeUser)).toBe(80000);
    });
  });

  describe('panel', () => {
    it('needs exactly three distinct, active, existing judges and an under_review membership', async () => {
      const m = await memberUnderReview(t, user);
      await assign(m.id, judges.slice(0, 2)).expect(400);
      await assign(m.id, [judges[0]!, judges[0]!, judges[1]!]).expect(400);
      await assign(m.id, [judges[0]!, judges[1]!, '64b000000000000000000000']).expect(404);
      await t.http().patch(`${A}/club-judges/${judges[2]}`).set(auth(admin)).send({ active: false }).expect(200);
      const off = await assign(m.id).expect(409);
      expect(off.body.code).toBe('JUDGE_INACTIVE');
      const ok = await assign(m.id, [judges[0]!, judges[1]!, judges[3]!]).expect(200);
      expect(ok.body.judging.judges.map((j: { name: string }) => j.name)).toEqual(['داور اول', 'داور دوم', 'داور چهارم']);
      expect(ok.body.judging).toMatchObject({ assignedAt: expect.any(String) });
      expect(ok.body.status).toBe('under_review');
    });

    it('the admin records and approves each evaluation; the final outcome is the majority of three', async () => {
      const m = await memberUnderReview(t, user);
      await assign(m.id).expect(200);
      // approval needs an evaluation first
      await approveEval(m.id, judges[0]!).expect(409);
      await evaluate(m.id, judges[0]!, GOOD).expect(200);
      await evaluate(m.id, judges[1]!, GOOD).expect(200);
      await evaluate(m.id, judges[2]!, BAD).expect(200);
      await approveEval(m.id, judges[0]!).expect(200);
      await approveEval(m.id, judges[1]!).expect(200);
      expect((await detail(m.id)).status).toBe('under_review');
      const last = await approveEval(m.id, judges[2]!).expect(200);
      expect(last.body.status).toBe('approved');
      expect(last.body.judging.outcome).toBe('approved');
      const d = await detail(m.id);
      expect(d.status).toBe('approved');
      expect(d.judging.judges.every((j: { approval?: { status: string; by: string; at: string } }) => j.approval?.status === 'approved' && j.approval.by && j.approval.at)).toBe(true);
      expect(d.review).toMatchObject({ decision: 'approve' });
      // certificate can now be issued
      await t.http().post(`${A}/club-memberships/${m.id}/certificate`).set(auth(admin)).expect(201);
    });

    it('two approved rejections reject the video; a split three-way vote asks for a correction', async () => {
      const m = await memberUnderReview(t, user);
      await panel(m.id, [BAD, BAD, GOOD]);
      expect((await detail(m.id)).status).toBe('rejected');
      const u2 = await newUser(t, '09122222222');
      const m2 = await memberUnderReview(t, u2);
      await panel(m2.id, [GOOD, BAD, { decision: 'correction', feedback: 'ویدیو را از روبه‌رو ضبط کنید.' }]);
      expect((await detail(m2.id)).status).toBe('correction_required');
    });

    it('a rejected evaluation must be redone and cannot count; approved evaluations are frozen', async () => {
      const m = await memberUnderReview(t, user);
      await assign(m.id).expect(200);
      await evaluate(m.id, judges[0]!, GOOD).expect(200);
      const short = await approveEval(m.id, judges[0]!, { decision: 'reject' }).expect(400);
      expect(short.body.code).toBeTruthy();
      await approveEval(m.id, judges[0]!, { decision: 'reject', note: 'امتیازها با ویدیو سازگار نیست.' }).expect(200);
      let d = await detail(m.id);
      expect(d.judging.judges[0].approval).toMatchObject({ status: 'rejected', note: 'امتیازها با ویدیو سازگار نیست.' });
      await evaluate(m.id, judges[0]!, GOOD).expect(200); // redo clears the rejected approval
      d = await detail(m.id);
      expect(d.judging.judges[0].approval).toBeUndefined();
      await approveEval(m.id, judges[0]!).expect(200);
      const frozen = await evaluate(m.id, judges[0]!, BAD).expect(409);
      expect(frozen.body.code).toBe('INVALID_CLUB_STATUS');
      // the panel is locked once an evaluation exists
      const locked = await assign(m.id, [judges[1]!, judges[2]!, judges[3]!]).expect(409);
      expect(locked.body.code).toBe('PANEL_LOCKED');
    });

    it('a judge outside the panel is refused; non-admins are refused', async () => {
      const m = await memberUnderReview(t, user);
      await assign(m.id).expect(200);
      await evaluate(m.id, judges[3]!, GOOD).expect(404);
      await t.http().put(`${A}/club-memberships/${m.id}/judges`).set(auth(user)).send({ judgeIds: judges.slice(0, 3) }).expect(403);
    });

    it('once judges are assigned the direct review is closed; without judges it still works (old memberships)', async () => {
      const m = await memberUnderReview(t, user);
      await assign(m.id).expect(200);
      const r = await t.http().post(`${A}/club-memberships/${m.id}/review`).set(auth(admin)).send(GOOD).expect(409);
      expect(r.body.code).toBe('PANEL_IN_PROGRESS');
      const u2 = await newUser(t, '09122222222');
      const m2 = await memberUnderReview(t, u2);
      await t.http().post(`${A}/club-memberships/${m2.id}/review`).set(auth(admin)).send(GOOD).expect(200);
      await t.http().post(`${A}/club-memberships/${m2.id}/certificate`).set(auth(admin)).expect(201);
    });

    it('a new video starts a fresh panel (the old one is not kept as current)', async () => {
      const m = await memberUnderReview(t, user);
      await panel(m.id, [GOOD, BAD, { decision: 'correction', feedback: 'ویدیو را از روبه‌رو ضبط کنید.' }]);
      const fileId = await uploadVideo(t, user);
      await t.http().post(`${M}/video`).set(auth(user)).send({ fileId }).expect(200);
      expect((await detail(m.id)).judging).toBeUndefined();
    });
  });

  describe('appeal', () => {
    const appeal = (body: object = { reason: 'به نظرم ویدیو استاندارد را رعایت می‌کند.' }) => t.http().post(`${M}/appeal`).set(auth(user)).send(body);
    const decide = (id: string, body: object) => t.http().post(`${A}/club-memberships/${id}/appeal/decision`).set(auth(admin)).send(body);

    it('is offered only on a rejected membership: canAppeal drives the student UI', async () => {
      const m = await memberUnderReview(t, user);
      expect((await t.http().get(M).set(auth(user)).expect(200)).body.canAppeal).toBe(false);
      await appeal().expect(409);
      await panel(m.id, [BAD, BAD, GOOD]);
      const mine = (await t.http().get(M).set(auth(user)).expect(200)).body;
      expect(mine).toMatchObject({ status: 'rejected', canAppeal: true });
      expect(mine.judging).toBeUndefined(); // judges are not shown to the student
    });

    it('validates the reason, files once, and the admin sees it in the queue', async () => {
      const id = await rejected();
      await appeal({ reason: 'کوتاه' }).expect(400);
      const ok = await appeal().expect(200);
      expect(ok.body).toMatchObject({ status: 'rejected', canAppeal: false, appeal: { status: 'pending', reason: expect.any(String) } });
      const again = await appeal().expect(409);
      expect(again.body.code).toBe('APPEAL_NOT_ALLOWED');
      const q = await t.http().get(`${A}/club-memberships?appeal=pending`).set(auth(admin)).expect(200);
      expect(q.body.total).toBe(1);
      expect(q.body.items[0]).toMatchObject({ id, appeal: { status: 'pending' } });
      const none = await t.http().get(`${A}/club-memberships?appeal=denied`).set(auth(admin)).expect(200);
      expect(none.body.total).toBe(0);
    });

    it('notifies the admins when filed and the student when decided', async () => {
      const id = await rejected();
      await appeal().expect(200);
      await new Promise((r) => setTimeout(r, 300));
      const adminNotes = await t.http().get('/api/v1/notifications').set(auth(admin)).expect(200);
      expect(JSON.stringify(adminNotes.body)).toContain('club_appeal_filed');
      await decide(id, { decision: 'deny', note: 'ویدیو استاندارد را رعایت نمی‌کند.' }).expect(200);
      await new Promise((r) => setTimeout(r, 300));
      const notes = await t.http().get('/api/v1/notifications').set(auth(user)).expect(200);
      const s = JSON.stringify(notes.body);
      expect(s).toContain('club_appeal_decided');
      expect(s).toContain('ویدیو استاندارد را رعایت نمی‌کند.');
    });

    it('denied: exactly one more video can be uploaded, never a second', async () => {
      const id = await rejected();
      await appeal().expect(200);
      await decide(id, { decision: 'deny', note: 'ویدیو استاندارد را رعایت نمی‌کند.' }).expect(200);
      const mine = (await t.http().get(M).set(auth(user)).expect(200)).body;
      expect(mine).toMatchObject({ status: 'video_pending', canAppeal: false, extraSubmission: 'available', appeal: { status: 'denied', decisionNote: 'ویدیو استاندارد را رعایت نمی‌کند.' } });
      const fileId = await uploadVideo(t, user);
      const sub = await t.http().post(`${M}/video`).set(auth(user)).send({ fileId }).expect(200);
      expect(sub.body).toMatchObject({ status: 'under_review', extraSubmission: 'used', submissionCount: 2 });
      // rejected again: no second appeal, no second extra submission
      await panel(id, [BAD, BAD, BAD]);
      const after = (await t.http().get(M).set(auth(user)).expect(200)).body;
      expect(after).toMatchObject({ status: 'rejected', canAppeal: false, extraSubmission: 'used' });
      expect((await appeal().expect(409)).body.code).toBe('APPEAL_NOT_ALLOWED');
      const f2 = await uploadVideo(t, user);
      expect((await t.http().post(`${M}/video`).set(auth(user)).send({ fileId: f2 }).expect(409)).body.code).toBe('INVALID_CLUB_STATUS');
    });

    it('two concurrent resubmissions: only one wins', async () => {
      const id = await rejected();
      await appeal().expect(200);
      await decide(id, { decision: 'deny', note: 'ویدیو استاندارد را رعایت نمی‌کند.' }).expect(200);
      const [f1, f2] = [await uploadVideo(t, user), await uploadVideo(t, user)];
      const rs = await Promise.all([f1, f2].map((fileId) => t.http().post(`${M}/video`).set(auth(user)).send({ fileId })));
      expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
      expect((await detail(id)).submissionCount).toBe(2);
    });

    it('upheld: the membership becomes approved and a certificate can be issued', async () => {
      const id = await rejected();
      await appeal().expect(200);
      const r = await decide(id, { decision: 'uphold' }).expect(200);
      expect(r.body).toMatchObject({ status: 'approved', appeal: { status: 'upheld', decidedAt: expect.any(String) } });
      const d = await detail(id);
      expect(d.appeal.decidedBy).toBeTruthy();
      await t.http().post(`${A}/club-memberships/${id}/certificate`).set(auth(admin)).expect(201);
    });

    it('a decision needs a pending appeal and a reason when denying; only once', async () => {
      const id = await rejected();
      expect((await decide(id, { decision: 'uphold' }).expect(409)).body.code).toBe('APPEAL_NOT_PENDING');
      await appeal().expect(200);
      await decide(id, { decision: 'deny' }).expect(400);
      await decide(id, { decision: 'deny', note: 'ویدیو استاندارد را رعایت نمی‌کند.' }).expect(200);
      expect((await decide(id, { decision: 'uphold' }).expect(409)).body.code).toBe('APPEAL_NOT_PENDING');
      await t.http().post(`${A}/club-memberships/${id}/appeal/decision`).set(auth(user)).send({ decision: 'uphold' }).expect(403);
    });

    it('re-registering after a final rejection starts a clean attempt', async () => {
      const id = await rejected();
      await appeal().expect(200);
      const blocked = await t.http().post(M).set(auth(user)).send({ disciplineId: 'taekwondo' }).expect(409);
      expect(blocked.body.code).toBe('APPEAL_PENDING');
      await decide(id, { decision: 'deny', note: 'ویدیو استاندارد را رعایت نمی‌کند.' }).expect(200);
      await t.http().post(`${M}/video`).set(auth(user)).send({ fileId: await uploadVideo(t, user) }).expect(200);
      await panel(id, [BAD, BAD, BAD]);
      const fresh = await t.http().post(M).set(auth(user)).send({ disciplineId: 'taekwondo' }).expect(201);
      expect(fresh.body).toMatchObject({ status: 'registered', canAppeal: false });
      expect(fresh.body.appeal).toBeUndefined();
      expect(fresh.body.extraSubmission).toBeUndefined();
    });
  });

  it('old memberships without judging/appeal fields keep their DTO shape', async () => {
    const m = await memberUnderReview(t, user);
    const col = t.mongo.collection('clubmemberships');
    await col.updateOne({}, { $unset: { judging: 1, appeal: 1, extraSubmission: 1 } });
    const d = await detail(m.id);
    expect(d.judging).toBeUndefined();
    expect(d.appeal).toBeUndefined();
    expect((await t.http().get(M).set(auth(user)).expect(200)).body.canAppeal).toBe(false);
  });
});
