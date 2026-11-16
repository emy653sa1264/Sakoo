import { setAccessToken } from '@/lib/api';
import {
  approveRegistration,
  fetchAllRegistrations,
  fetchFileBlob,
  fetchRegistrations,
  fetchVideoQueueStats,
  rejectRegistration,
  requestCorrection,
} from './api';
import { registrationsCsv, toCsv } from './csv';
import type { RegistrationRow } from './types';

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function mockFetch(handler: (url: string, init: RequestInit) => Response) {
  const fn = vi.fn((input: RequestInfo | URL, init?: RequestInit) => Promise.resolve(handler(String(input), init ?? {})));
  vi.stubGlobal('fetch', fn);
  return fn;
}

const row = (over: Partial<RegistrationRow> = {}): RegistrationRow => ({
  id: 'a1',
  name: 'علی رضایی',
  trackingCode: '84217',
  role: 'coach',
  city: 'شیراز',
  docsRequired: 2,
  docsProvided: 2,
  waitingHours: 52,
  status: 'pending',
  ...over,
});

beforeEach(() => setAccessToken('tok'));
afterEach(() => vi.unstubAllGlobals());

describe('admin api', () => {
  it('builds the queue query from filters and drops empty values', async () => {
    const fetch = mockFetch(() => json(200, { items: [], total: 0, counts: {} }));
    await fetchRegistrations({ status: 'pending', role: 'coach', q: '', sort: 'newest', page: 2, provinceId: 'fars' });
    expect(fetch.mock.calls[0][0]).toBe('/api/v1/admin/registrations?status=pending&role=coach&sort=newest&page=2&provinceId=fars&limit=20');
  });

  it('reads the club-180 video queue from the memberships under review', async () => {
    const fetch = mockFetch(() =>
      json(200, { items: [{ id: 'm1', video: { fileId: 'f1', submittedAt: '2026-11-14T08:00:00.000Z' }, updatedAt: '2026-11-14T08:00:01.000Z' }], total: 3, page: 1, limit: 1 }),
    );
    expect(await fetchVideoQueueStats()).toEqual({ queued: 3, oldestAt: '2026-11-14T08:00:00.000Z' });
    expect(fetch.mock.calls[0][0]).toBe('/api/v1/admin/club-memberships?status=under_review&limit=1');
    mockFetch(() => json(200, { items: [], total: 0, page: 1, limit: 1 }));
    expect(await fetchVideoQueueStats()).toEqual({ queued: 0, oldestAt: null });
  });

  it('posts decisions to the exact routes', async () => {
    const fetch = mockFetch(() => json(200, { id: 'a1' }));
    await approveRegistration('a1');
    await rejectRegistration('a1', 'مدارک ناقص و ناخوانا است');
    await requestCorrection('a1', 'گواهی را دوباره بارگذاری کنید', [{ key: 'certificate', note: 'ناخوانا' }]);
    const calls = fetch.mock.calls.map(([u, i]) => [u, i?.method, i?.body]);
    expect(calls).toEqual([
      ['/api/v1/admin/registrations/a1/approve', 'POST', undefined],
      ['/api/v1/admin/registrations/a1/reject', 'POST', JSON.stringify({ message: 'مدارک ناقص و ناخوانا است' })],
      [
        '/api/v1/admin/registrations/a1/request-correction',
        'POST',
        JSON.stringify({ message: 'گواهی را دوباره بارگذاری کنید', items: [{ key: 'certificate', note: 'ناخوانا' }] }),
      ],
    ]);
  });

  it('fetchAllRegistrations pages through with limit 100', async () => {
    const fetch = mockFetch((url) => {
      const page = Number(new URL(url, 'http://x').searchParams.get('page'));
      const items = page === 1 ? Array.from({ length: 100 }, (_, i) => row({ id: `p1-${i}` })) : [row({ id: 'p2' })];
      return json(200, { items, total: 101, counts: {} });
    });
    const all = await fetchAllRegistrations({ status: 'pending', sort: 'oldest', page: 3 });
    expect(all).toHaveLength(101);
    expect(fetch.mock.calls.map(([u]) => new URL(String(u), 'http://x').searchParams.get('limit'))).toEqual(['100', '100']);
  });

  it('fetchFileBlob sends the bearer token and refreshes once on 401', async () => {
    let n = 0;
    const fetch = mockFetch((url) => {
      if (url.endsWith('/auth/refresh')) return json(200, { accessToken: 'tok2', user: {} });
      n++;
      return n === 1 ? json(401, { code: 'UNAUTHORIZED', message: 'x' }) : new Response('%PDF', { status: 200 });
    });
    const blob = await fetchFileBlob('f1');
    expect(await blob.text()).toBe('%PDF');
    const fileCalls = fetch.mock.calls.filter(([u]) => String(u) === '/api/v1/files/f1');
    expect(fileCalls).toHaveLength(2);
    expect(new Headers(fileCalls[1][1]?.headers).get('Authorization')).toBe('Bearer tok2');
  });

  it('fetchFileBlob turns error JSON into ApiError', async () => {
    mockFetch(() => json(403, { code: 'FORBIDDEN', message: 'دسترسی ندارید.' }));
    await expect(fetchFileBlob('f1')).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN', message: 'دسترسی ندارید.' });
  });
});

describe('csv', () => {
  it('escapes quotes, commas and newlines and starts with a BOM', () => {
    expect(toCsv([['a', 'b,c'], ['"x"', 'l1\nl2']])).toBe('﻿a,"b,c"\r\n"""x""","l1\nl2"');
  });

  it('formats registration rows with Persian headers and labels', () => {
    const csv = registrationsCsv([row(), row({ role: 'parent', docsRequired: 0, docsProvided: 0, status: 'rejected' })]);
    const lines = csv.replace('﻿', '').split('\r\n');
    expect(lines[0]).toBe('نام,کد پیگیری,نقش,شهر,مدارک,ساعت انتظار,وضعیت');
    expect(lines[1]).toBe('علی رضایی,84217,مربی,شیراز,2 از 2,52,در انتظار بررسی');
    expect(lines[2]).toBe('علی رضایی,84217,والدین,شیراز,—,52,رد شد');
  });
});
