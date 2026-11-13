import { KavenegarProvider } from '../src/sms/kavenegar.provider';

const KEY = 'SECRETKEY123';
const ok = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body }) as Response;

describe('KavenegarProvider', () => {
  it('uses verify/lookup for token messages', async () => {
    const fetchFn = jest.fn(async () => ok({ return: { status: 200 }, entries: [{ messageid: 77 }] }));
    const p = new KavenegarProvider(KEY, fetchFn as unknown as typeof fetch);
    const r = await p.send({ to: '09190000000', templateCode: 'sakko-otp', text: '', token: '123456' });
    expect(r.providerMessageId).toBe('77');
    const url = new URL((fetchFn.mock.calls[0] as unknown as [string])[0]);
    expect(url.origin + url.pathname).toBe(`https://api.kavenegar.com/v1/${KEY}/verify/lookup.json`);
    expect(url.searchParams.get('receptor')).toBe('09190000000');
    expect(url.searchParams.get('token')).toBe('123456');
    expect(url.searchParams.get('template')).toBe('sakko-otp');
  });

  it('uses sms/send for plain text', async () => {
    const fetchFn = jest.fn(async () => ok({ return: { status: 200 }, entries: [{ messageid: 5 }] }));
    const p = new KavenegarProvider(KEY, fetchFn as unknown as typeof fetch);
    await p.send({ to: '09190000000', templateCode: 'SMS-03', text: 'سلام' });
    const url = new URL((fetchFn.mock.calls[0] as unknown as [string])[0]);
    expect(url.pathname).toBe(`/v1/${KEY}/sms/send.json`);
    expect(url.searchParams.get('message')).toBe('سلام');
  });

  it.each([
    ['network error', async () => { throw new Error(`connect failed https://api.kavenegar.com/v1/${KEY}/sms/send.json`); }],
    ['http 500', async () => ok({}, 500)],
    ['api status 411', async () => ok({ return: { status: 411, message: `bad ${KEY}` } })],
    ['invalid json', async () => ({ ok: true, status: 200, json: async () => { throw new Error(KEY); } }) as unknown as Response],
  ])('never leaks the API key in the thrown error (%s)', async (_n, impl) => {
    const p = new KavenegarProvider(KEY, impl as unknown as typeof fetch);
    const err = await p.send({ to: '09190000000', templateCode: 'SMS-03', text: 'x' }).then(() => null, (e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect(String(err!.message)).not.toContain(KEY);
    expect(String(err!.stack)).not.toContain(KEY);
  });
});
