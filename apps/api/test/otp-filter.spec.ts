import type { ArgumentsHost } from '@nestjs/common';
import { AppError } from '../src/common/errors';
import { AppExceptionFilter } from '../src/common/http-exception.filter';
import { messages } from '../src/common/messages.fa';

describe('AppExceptionFilter with OTP 429 codes', () => {
  it.each(['OTP_TOO_SOON', 'OTP_DAILY_LIMIT', 'OTP_IP_LIMIT', 'OTP_LOCKED'] as const)('%s keeps its code and sets Retry-After', (code) => {
    const headers: Record<string, string> = {};
    let status = 0;
    let body: unknown;
    const res = {
      setHeader: (k: string, v: string) => void (headers[k] = v),
      removeHeader: () => undefined,
      status: (s: number) => ((status = s), { json: (b: unknown) => void (body = b) }),
    };
    const host = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => ({}) }) } as unknown as ArgumentsHost;
    new AppExceptionFilter().catch(new AppError(code, 429, { retryAfterSeconds: 42 }), host);
    expect(status).toBe(429);
    expect(headers['Retry-After']).toBe('42');
    expect(body).toEqual({ code, message: messages[code], details: { retryAfterSeconds: 42 } });
  });
});
