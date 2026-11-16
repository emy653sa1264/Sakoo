import { mockFetch } from '@/test/render';
import { familyKeys, fetchChildProgram, issueLinkCode, linkChild } from './api';

afterEach(() => vi.unstubAllGlobals());

describe('family api', () => {
  it('posts the link code request and the parent code', async () => {
    const fetch = mockFetch({
      'POST /student/parent-link-code': () => ({ code: '123456', expiresAt: '2026-11-23T10:00:00.000Z' }),
      'POST /parent/children': (body) => ({ id: 's1', name: 'سارا محمدی', echo: body }),
    });
    await expect(issueLinkCode()).resolves.toEqual({ code: '123456', expiresAt: '2026-11-23T10:00:00.000Z' });
    await expect(linkChild('654321')).resolves.toMatchObject({ id: 's1', echo: { code: '654321' } });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('mocks the missing child program endpoint without a network call', async () => {
    const fetch = mockFetch({});
    await expect(fetchChildProgram('s1')).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('scopes parent keys per child', () => {
    expect(familyKeys.child('a', 'dashboard')).not.toEqual(familyKeys.child('b', 'dashboard'));
  });
});
