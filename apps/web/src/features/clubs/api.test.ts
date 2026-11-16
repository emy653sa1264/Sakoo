import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken, uploadFile } from '@/lib/api';
import { mockFetch } from '@/test/render';
import { joinClub, reviewMembership, verifyCertificate } from './api';

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('clubs api', () => {
  it('posts the join body to the club membership route', async () => {
    const fetch = mockFetch({ 'POST /professional-clubs/180/membership': (b) => ({ ok: b }) });
    await joinClub('180', { disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' });
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe('/api/v1/professional-clubs/180/membership');
    expect(JSON.parse(String(init?.body))).toEqual({ disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' });
  });

  it('encodes the certificate code for public verification', async () => {
    const fetch = mockFetch({ 'GET /verify/SK-180-0427': () => ({ valid: true }) });
    await verifyCertificate('SK-180-0427');
    expect(String(fetch.mock.calls[0][0])).toBe('/api/v1/verify/SK-180-0427');
  });

  it('sends review scores and feedback', async () => {
    const fetch = mockFetch({ 'POST /admin/club-memberships/m1/review': () => ({}) });
    await reviewMembership('m1', { decision: 'approve', scores: { angle: 10, stability: 9, unassisted: 8 } });
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ decision: 'approve', scores: { angle: 10, stability: 9, unassisted: 8 } });
  });
});

describe('uploadFile(video)', () => {
  it('uploads to /files?kind=video with progress', async () => {
    const opened: string[] = [];
    class FakeXhr {
      upload: { onprogress?: (e: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
      status = 201;
      responseText = JSON.stringify({ id: 'v1', mime: 'video/mp4', size: 10, originalName: 'a.mp4' });
      withCredentials = false;
      onload?: () => void;
      onerror?: () => void;
      open(_m: string, url: string) {
        opened.push(url);
      }
      setRequestHeader() {}
      send() {
        this.upload.onprogress?.({ lengthComputable: true, loaded: 5, total: 10 });
        this.onload?.();
      }
    }
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    const progress: number[] = [];
    const out = await uploadFile('video', new File(['x'], 'a.mp4', { type: 'video/mp4' }), (p) => progress.push(p));
    expect(opened[0]).toBe('/api/v1/files?kind=video');
    expect(out.id).toBe('v1');
    expect(progress).toEqual([50, 100]);
  });
});
