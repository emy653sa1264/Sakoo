import { AppError } from '../src/common/errors';
import { UsersService } from '../src/users/users.service';

const ID = '64b7f0f0f0f0f0f0f0f0f0f0';
/** users.findById(id).select(..).lean() chain whose terminal promise is supplied by the test. */
const model = (terminal: () => Promise<unknown>) => ({
  findById: () => ({ select: () => ({ lean: terminal }), lean: terminal }),
  findOne: () => ({ select: () => ({ lean: terminal }), lean: terminal }),
});
const svc = (terminal: () => Promise<unknown>) => new UsersService(model(terminal) as never, {} as never, {} as never);
const named = (name: string, message = 'x') => Object.assign(new Error(message), { name });

async function code(p: Promise<unknown>): Promise<unknown> {
  return p.then(() => null, (e: unknown) => e);
}

describe('UsersService database outage mapping', () => {
  afterEach(() => jest.useRealTimers());

  it.each([
    ['MongooseServerSelectionError', 'x'],
    ['MongoServerSelectionError', 'x'],
    ['MongoNetworkError', 'x'],
    ['MongoNetworkTimeoutError', 'x'],
    ['MongoNotConnectedError', 'x'],
    ['MongooseError', 'Operation `users.findOne()` buffering timed out after 10000ms'],
  ])('getAuthState maps %s to 503 SERVICE_UNAVAILABLE', async (name, message) => {
    const e = await code(svc(() => Promise.reject(named(name, message))).getAuthState(ID));
    expect(e).toBeInstanceOf(AppError);
    expect(e).toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
  });

  it('findById maps outages the same way', async () => {
    const e = await code(svc(() => Promise.reject(named('MongoNetworkError'))).findById(ID));
    expect(e).toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
  });

  const reads: Array<[string, (u: UsersService) => Promise<unknown>]> = [
    ['isActive', (u) => u.isActive(ID)],
    ['findByNationalId', (u) => u.findByNationalId('1234567890')],
    ['findByMobile', (u) => u.findByMobile('09123456789')],
    ['findAuthByNationalId', (u) => u.findAuthByNationalId('1234567890')],
  ];

  it.each(reads)('%s maps an outage to 503', async (_n, call) => {
    const e = await code(call(svc(() => Promise.reject(named('MongoServerSelectionError')))));
    expect(e).toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
  });

  it.each(reads)('%s is cut off with 503 after ~2 s when the database hangs', async (_n, call) => {
    jest.useFakeTimers();
    const p = code(call(svc(() => new Promise(() => undefined))));
    await jest.advanceTimersByTimeAsync(2001);
    expect(await p).toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
  });

  it('a read that hangs is cut off with 503 after ~2 s', async () => {
    jest.useFakeTimers();
    const p = code(svc(() => new Promise(() => undefined)).getAuthState(ID));
    await jest.advanceTimersByTimeAsync(1999);
    let settled = false;
    void p.then(() => (settled = true));
    await jest.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await jest.advanceTimersByTimeAsync(2);
    expect(await p).toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
  });

  it('unrelated errors are not disguised as outages', async () => {
    const e = await code(svc(() => Promise.reject(new TypeError('bug'))).getAuthState(ID));
    expect(e).toBeInstanceOf(TypeError);
  });

  it('a healthy read passes through untouched', async () => {
    const r = await svc(() => Promise.resolve({ _id: ID, role: 'student', status: 'approved' })).getAuthState(ID);
    expect(r).toEqual({ role: 'student', status: 'approved' });
  });
});
