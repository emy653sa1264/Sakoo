import { TestApp } from './test-app.js';
import { auth } from './helpers.js';
import { spaceBody } from './space-helpers.js';

/** YYYY-MM-DD of the next date (at least `minAhead` days away) whose SEKO weekday is `day` (0 = Saturday). */
export function nextDate(day: number, minAhead = 3): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + minAhead);
  while ((d.getUTCDay() + 1) % 7 !== day) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

/** Creates a space for `token` and has the admin publish it. */
export async function publishedSpace(t: TestApp, token: string, admin: string, over: Record<string, unknown> = {}) {
  const r = await t.http().post('/api/v1/spaces/mine').set(auth(token)).send(await spaceBody(t, token, over)).expect(201);
  await t.http().post(`/api/v1/admin/spaces/${r.body.id}/approve`).set(auth(admin)).expect(200);
  return r.body.id as string;
}
