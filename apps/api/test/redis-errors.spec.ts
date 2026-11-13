import { Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { logRedisFailure } from '../src/redis/redis-errors';
import { RateLimiter } from '../src/redis/rate-limiter';
import { SessionStore } from '../src/auth/session.store';

const named = (name: string, message: string) => Object.assign(new Error(message), { name });

describe('redis failure logging', () => {
  let spy: jest.SpyInstance;
  beforeEach(() => {
    spy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => spy.mockRestore());

  it.each(['ReplyError', 'ParserError', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError'])('%s is logged as a script error', (name) => {
    logRedisFailure(new Logger('X'), named(name, 'redis://user:secret@host ERR user_script:1'));
    expect(spy).toHaveBeenCalledWith(`redis script error: ${name}`);
  });

  it.each(['Error', 'MaxRetriesPerRequestError', 'AggregateError'])('%s is logged as unavailable', (name) => {
    logRedisFailure(new Logger('X'), named(name, 'Connection is closed redis://u:secret@h'));
    expect(spy).toHaveBeenCalledWith(`redis unavailable: ${name}`);
  });

  it('non-errors are logged by typeof only', () => {
    logRedisFailure(new Logger('X'), 'secret-string');
    expect(spy).toHaveBeenCalledWith('redis unavailable: string');
  });

  it('never logs the message', () => {
    logRedisFailure(new Logger('X'), named('ReplyError', 'SECRET-MESSAGE'));
    expect(JSON.stringify(spy.mock.calls)).not.toContain('SECRET');
  });

  it('RateLimiter and SessionStore route Lua errors to the script-error line and still answer 503', async () => {
    const redis = { eval: async () => { throw named('ReplyError', 'ERR Error running script'); } } as unknown as Redis;
    await expect(new RateLimiter(redis).hit('k', 1, 1)).rejects.toMatchObject({ status: 503 });
    await expect(new SessionStore(redis).rotate('A'.repeat(32), 'j')).rejects.toMatchObject({ status: 503 });
    expect(spy.mock.calls.map((c) => c[0])).toEqual(['redis script error: ReplyError', 'redis script error: ReplyError']);
  });
});
