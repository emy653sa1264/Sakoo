import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent, makeParent, auth, eventually } from './training-helpers.js';

describe('parent ↔ coach messages', () => {
  let t: TestApp;
  let coach: { id: string; token: string };
  let otherCoach: { id: string; token: string };
  let sara: { id: string; token: string };
  let nima: { id: string; token: string };
  let parent: { id: string; token: string };
  let otherParent: { id: string; token: string };

  const link = async (p: { token: string }, s: { token: string }) => {
    const code = (await t.http().post('/api/v1/student/parent-link-code').set(auth(s.token)).expect(201)).body.code;
    await t.http().post('/api/v1/parent/children').set(auth(p.token)).send({ code }).expect(201);
  };
  const send = (from: { token: string }, path: string, body: object) => t.http().post(`/api/v1/${path}`).set(auth(from.token)).send(body);
  const unread = async (u: { token: string }) => (await t.http().get('/api/v1/messages/unread-count').set(auth(u.token)).expect(200)).body.count;

  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    coach = await makeCoach(t, '09121000001', '4218');
    otherCoach = await makeCoach(t, '09121000002', '5555', 'مریم', 'کاظمی');
    sara = await makeStudent(t, '09121000011', coach.id);
    nima = await makeStudent(t, '09121000013', otherCoach.id, 'نیما', 'احمدی');
    parent = await makeParent(t, '09121000021');
    otherParent = await makeParent(t, '09121000022', 'مهدی', 'کریمی');
    await link(parent, sara);
  });

  it("parent's threads list the coach of each linked child, even before any message", async () => {
    const r = await t.http().get('/api/v1/parent/messages/threads').set(auth(parent.token)).expect(200);
    expect(r.body).toEqual([
      { peerId: coach.id, peerName: 'علی رضایی', children: [{ id: sara.id, name: 'سارا محمدی' }], unread: 0, lastMessage: null },
    ]);
    expect((await t.http().get('/api/v1/parent/messages/threads').set(auth(otherParent.token)).expect(200)).body).toEqual([]);
  });

  it('round trip: send, unread count, notification once, mark read on open, reply', async () => {
    const m = await send(parent, `parent/messages/threads/${coach.id}`, { body: '  سلام، سارا فردا نمی‌آید.  ' }).expect(201);
    expect(m.body).toMatchObject({ body: 'سلام، سارا فردا نمی‌آید.', fromMe: true });
    await send(parent, `parent/messages/threads/${coach.id}`, { body: 'ممنون' }).expect(201);
    expect(await unread(coach)).toBe(2);
    expect(await unread(parent)).toBe(0);

    const threads = (await t.http().get('/api/v1/coach/messages/threads').set(auth(coach.token)).expect(200)).body;
    expect(threads).toHaveLength(1);
    expect(threads[0]).toMatchObject({ peerId: parent.id, peerName: 'رضا محمدی', unread: 2, children: [{ id: sara.id, name: 'سارا محمدی' }] });
    expect(threads[0].lastMessage).toMatchObject({ body: 'ممنون', fromMe: false });

    await eventually(async () => {
      const n = (await t.http().get('/api/v1/notifications').set(auth(coach.token)).expect(200)).body.items.filter((i: any) => i.type === 'message_received');
      expect(n).toHaveLength(1);
      expect(n[0]).toMatchObject({ title: 'پیام جدید از رضا محمدی', link: `/coach/messages?parent=${parent.id}` });
    });

    const thread = (await t.http().get(`/api/v1/coach/messages/threads/${parent.id}`).set(auth(coach.token)).expect(200)).body;
    expect(thread.peer).toMatchObject({ id: parent.id, name: 'رضا محمدی' });
    expect(thread.items.map((i: any) => i.body)).toEqual(['سلام، سارا فردا نمی‌آید.', 'ممنون']);
    expect(thread.items[0].fromMe).toBe(false);
    expect(thread.hasMore).toBe(false);
    expect(await unread(coach)).toBe(0);

    await send(coach, `coach/messages/threads/${parent.id}`, { body: 'باشه، ممنون از اطلاع.' }).expect(201);
    expect(await unread(parent)).toBe(1);
    const pt = (await t.http().get('/api/v1/parent/messages/threads').set(auth(parent.token)).expect(200)).body;
    expect(pt[0]).toMatchObject({ unread: 1, lastMessage: { body: 'باشه، ممنون از اطلاع.', fromMe: false } });
    await eventually(async () => {
      const n = (await t.http().get('/api/v1/notifications').set(auth(parent.token)).expect(200)).body.items;
      expect(n.find((i: any) => i.type === 'message_received')).toMatchObject({ link: `/parent/messages?coach=${coach.id}` });
    });
  });

  it('paginates newest-first pages with a before cursor (items oldest → newest)', async () => {
    for (let i = 1; i <= 35; i++) await send(parent, `parent/messages/threads/${coach.id}`, { body: `پیام ${i}` }).expect(201);
    const p1 = (await t.http().get(`/api/v1/parent/messages/threads/${coach.id}`).set(auth(parent.token)).expect(200)).body;
    expect(p1.items).toHaveLength(30);
    expect(p1.items[0].body).toBe('پیام 6');
    expect(p1.items[29].body).toBe('پیام 35');
    expect(p1.hasMore).toBe(true);
    const p2 = (await t.http().get(`/api/v1/parent/messages/threads/${coach.id}?before=${p1.items[0].id}`).set(auth(parent.token)).expect(200)).body;
    expect(p2.items.map((i: any) => i.body)).toEqual(['پیام 1', 'پیام 2', 'پیام 3', 'پیام 4', 'پیام 5']);
    expect(p2.hasMore).toBe(false);
    const small = (await t.http().get(`/api/v1/parent/messages/threads/${coach.id}?limit=2`).set(auth(parent.token)).expect(200)).body;
    expect(small.items.map((i: any) => i.body)).toEqual(['پیام 34', 'پیام 35']);
  });

  it('validates the body: empty, whitespace or over 1000 chars → 400', async () => {
    await send(parent, `parent/messages/threads/${coach.id}`, { body: '   ' }).expect(400);
    await send(parent, `parent/messages/threads/${coach.id}`, {}).expect(400);
    await send(parent, `parent/messages/threads/${coach.id}`, { body: 'x'.repeat(1001) }).expect(400);
    await t.http().get(`/api/v1/parent/messages/threads/${coach.id}?limit=500`).set(auth(parent.token)).expect(400);
  });

  it('authorization: only linked parent ↔ that child’s coach; roles enforced', async () => {
    // parent → a coach whose student is not their child
    await send(parent, `parent/messages/threads/${otherCoach.id}`, { body: 'سلام' }).expect(404);
    await t.http().get(`/api/v1/parent/messages/threads/${otherCoach.id}`).set(auth(parent.token)).expect(404);
    // coach → a parent not linked to any of their students
    await send(coach, `coach/messages/threads/${otherParent.id}`, { body: 'سلام' }).expect(404);
    await send(otherCoach, `coach/messages/threads/${parent.id}`, { body: 'سلام' }).expect(404);
    await t.http().get(`/api/v1/coach/messages/threads/${parent.id}`).set(auth(otherCoach.token)).expect(404);
    // invalid ids
    await t.http().get('/api/v1/parent/messages/threads/nope').set(auth(parent.token)).expect(404);
    await t.http().get(`/api/v1/parent/messages/threads/${coach.id}?before=nope`).set(auth(parent.token)).expect(400);
    // wrong roles
    await t.http().get('/api/v1/parent/messages/threads').set(auth(sara.token)).expect(403);
    await t.http().get('/api/v1/parent/messages/threads').set(auth(coach.token)).expect(403);
    await t.http().get('/api/v1/coach/messages/threads').set(auth(parent.token)).expect(403);
    await send(nima, `coach/messages/threads/${parent.id}`, { body: 'x' }).expect(403);
    await t.http().get('/api/v1/messages/unread-count').expect(401);
    // other parent cannot read the thread with the same coach
    await send(parent, `parent/messages/threads/${coach.id}`, { body: 'خصوصی' }).expect(201);
    await t.http().get(`/api/v1/parent/messages/threads/${coach.id}`).set(auth(otherParent.token)).expect(404);
  });

  it('replying marks the incoming messages read', async () => {
    await send(parent, `parent/messages/threads/${coach.id}`, { body: 'سلام' }).expect(201);
    expect(await unread(coach)).toBe(1);
    await send(coach, `coach/messages/threads/${parent.id}`, { body: 'سلام، بفرمایید' }).expect(201);
    expect(await unread(coach)).toBe(0);
    expect(await unread(parent)).toBe(1);
  });

  it('unlinking the child closes the thread', async () => {
    await send(parent, `parent/messages/threads/${coach.id}`, { body: 'سلام' }).expect(201);
    await t.http().delete(`/api/v1/parent/children/${sara.id}`).set(auth(parent.token)).expect(204);
    await t.http().get(`/api/v1/parent/messages/threads/${coach.id}`).set(auth(parent.token)).expect(404);
    await send(coach, `coach/messages/threads/${parent.id}`, { body: 'سلام' }).expect(404);
    expect((await t.http().get('/api/v1/coach/messages/threads').set(auth(coach.token)).expect(200)).body).toEqual([]);
  });

  it('opening a thread marks its message notifications read (p5 integration: bell matches the inbox)', async () => {
    await send(parent, `parent/messages/threads/${coach.id}`, { body: 'سلام' }).expect(201);
    const bell = async () => (await t.http().get('/api/v1/notifications?unread=true').set(auth(coach.token)).expect(200)).body.items.filter((i: any) => i.type === 'message_received');
    await eventually(async () => expect(await bell()).toHaveLength(1));
    // An unrelated notification of another type stays unread.
    await t.mongo.collection('notifications').insertOne({ userId: new Types.ObjectId(coach.id), type: 'tuition_received', title: 'x', createdAt: new Date(), updatedAt: new Date() });
    await t.http().get(`/api/v1/coach/messages/threads/${parent.id}`).set(auth(coach.token)).expect(200);
    expect(await bell()).toHaveLength(0);
    expect((await t.http().get('/api/v1/notifications?unread=true').set(auth(coach.token)).expect(200)).body.unreadCount).toBe(1);
  });

  it('replying also clears the replier’s message notifications from that peer', async () => {
    await send(coach, `coach/messages/threads/${parent.id}`, { body: 'سلام' }).expect(201);
    const bell = async () => (await t.http().get('/api/v1/notifications?unread=true').set(auth(parent.token)).expect(200)).body.items.filter((i: any) => i.type === 'message_received');
    await eventually(async () => expect(await bell()).toHaveLength(1));
    await send(parent, `parent/messages/threads/${coach.id}`, { body: 'ممنون' }).expect(201);
    expect(await bell()).toHaveLength(0);
  });
});
