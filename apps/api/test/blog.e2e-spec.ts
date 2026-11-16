import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser, uploadFile } from './helpers.js';

const A = '/api/v1/admin/blog/posts';

describe('blog', () => {
  let t: TestApp;
  let admin: string;
  let user: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    user = await newUser(t, '09120000501');
  });

  const post = (over: Record<string, unknown> = {}) => ({
    title: 'پنج تمرین پایه برای شروع تکواندو',
    slug: 'taekwondo-basics',
    excerpt: 'اگر تازه تکواندو را شروع کرده‌اید، این پنج تمرین را هر هفته انجام دهید.',
    body: 'متن کامل مقاله درباره تمرین‌های پایه.',
    category: 'آموزشی',
    tags: ['تکواندو', 'مبتدی'],
    ...over,
  });
  const create = async (over: Record<string, unknown> = {}) => (await t.http().post(A).set(auth(admin)).send(post(over)).expect(201)).body;

  it('admin creates drafts; publishing sets publishedAt once', async () => {
    const draft = await create();
    expect(draft).toMatchObject({ slug: 'taekwondo-basics', published: false, tags: ['تکواندو', 'مبتدی'] });
    expect(draft.publishedAt).toBeUndefined();
    const pub = await t.http().patch(`${A}/${draft.id}`).set(auth(admin)).send({ published: true }).expect(200);
    expect(pub.body.publishedAt).toBeTruthy();
    const again = await t.http().patch(`${A}/${draft.id}`).set(auth(admin)).send({ title: 'پنج تمرین پایه تکواندو' }).expect(200);
    expect(again.body.publishedAt).toBe(pub.body.publishedAt);
    const one = await t.http().get(`${A}/${draft.id}`).set(auth(admin)).expect(200);
    expect(one.body).toMatchObject({ title: 'پنج تمرین پایه تکواندو', body: 'متن کامل مقاله درباره تمرین‌های پایه.' });
    const list = await t.http().get(A).set(auth(admin)).expect(200);
    expect(list.body.total).toBe(1);
  });

  it('cover image must be uploaded by the admin and becomes viewable', async () => {
    const cover = await uploadFile(t, admin, 'photo');
    const p = await create({ coverFileId: cover });
    expect(p.coverFileId).toBe(cover);
    expect((await t.mongo.collection('storedfiles').findOne({ _id: new Types.ObjectId(cover) }))!.public).toBe(true);
    const foreign = await uploadFile(t, user, 'photo');
    expect((await t.http().post(A).set(auth(admin)).send(post({ slug: 'other', coverFileId: foreign })).expect(400)).body.code).toBe('FILE_NOT_OWNED');
  });

  it('validates input and unique slugs', async () => {
    await create();
    expect((await t.http().post(A).set(auth(admin)).send(post()).expect(409)).body.code).toBe('SLUG_TAKEN');
    for (const bad of [{ title: 'x' }, { slug: 'has space' }, { body: '' }, { tags: Array(11).fill('t') }]) {
      expect((await t.http().post(A).set(auth(admin)).send(post({ slug: 'new-one', ...bad })).expect(400)).body.code).toBe('VALIDATION_ERROR');
    }
  });

  it('deletes posts', async () => {
    const p = await create();
    await t.http().delete(`${A}/${p.id}`).set(auth(admin)).expect(204);
    await t.http().get(`${A}/${p.id}`).set(auth(admin)).expect(404);
    await t.http().delete(`${A}/${p.id}`).set(auth(admin)).expect(404);
    await t.http().patch(`${A}/nope`).set(auth(admin)).send({ published: true }).expect(404);
  });

  it('admin endpoints are super admin only', async () => {
    const p = await create();
    await t.http().get(A).set(auth(user)).expect(403);
    await t.http().post(A).set(auth(user)).send(post({ slug: 'x-2' })).expect(403);
    await t.http().patch(`${A}/${p.id}`).set(auth(user)).send({ published: true }).expect(403);
    await t.http().delete(`${A}/${p.id}`).set(auth(user)).expect(403);
    await t.http().get(A).expect(401);
  });

  it('public list shows published posts newest first without bodies; filters by category, tag and search', async () => {
    const a = await create({ published: true });
    await t.mongo.collection('posts').updateOne({ _id: new Types.ObjectId(a.id) }, { $set: { publishedAt: new Date(Date.now() - 86_400_000) } });
    await create({ slug: 'club-180-news', title: 'آغاز ثبت‌نام کلوب ۱۸۰ درجه', category: 'اخبار', tags: ['کلوب'], published: true });
    await create({ slug: 'draft', title: 'پیش‌نویس', published: false });
    const res = await t.http().get('/api/v1/blog/posts').expect(200);
    expect(res.body.items.map((p: { slug: string }) => p.slug)).toEqual(['club-180-news', 'taekwondo-basics']);
    expect(res.body.items[0]).not.toHaveProperty('body');
    expect(res.body.categories.sort()).toEqual(['آموزشی', 'اخبار'].sort());
    const cat = await t.http().get('/api/v1/blog/posts').query({ category: 'اخبار' }).expect(200);
    expect(cat.body.items).toHaveLength(1);
    const tag = await t.http().get('/api/v1/blog/posts').query({ tag: 'مبتدی' }).expect(200);
    expect(tag.body.items.map((p: { slug: string }) => p.slug)).toEqual(['taekwondo-basics']);
    const q = await t.http().get('/api/v1/blog/posts').query({ q: 'كلوب' }).expect(200);
    expect(q.body.items.map((p: { slug: string }) => p.slug)).toEqual(['club-180-news']);
  });

  it('public detail by slug (Persian slugs too); drafts and unknown slugs → 404', async () => {
    await create({ slug: 'آموزش-تکواندو', published: true });
    await create({ slug: 'draft', published: false });
    const res = await t.http().get(`/api/v1/blog/posts/${encodeURIComponent('آموزش-تکواندو')}`).expect(200);
    expect(res.body).toMatchObject({ slug: 'آموزش-تکواندو', body: 'متن کامل مقاله درباره تمرین‌های پایه.' });
    expect(res.body).not.toHaveProperty('published');
    await t.http().get('/api/v1/blog/posts/draft').expect(404);
    await t.http().get('/api/v1/blog/posts/nope').expect(404);
  });
});
