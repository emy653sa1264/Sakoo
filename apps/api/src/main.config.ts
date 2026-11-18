import { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { toAsciiDigits } from '@seko/shared';
import { env } from './config/env.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';

export type TrustProxy = boolean | number | string;

/**
 * Express `trust proxy` from TRUST_PROXY: unset/empty/"false"/"0" → off (req.ip is the socket address, so a
 * spoofed X-Forwarded-For is ignored); "true" → trust every hop; a number → that many reverse proxies;
 * anything else → an Express address list (e.g. "loopback, 10.0.0.0/8").
 */
export function parseTrustProxy(raw: string | undefined): TrustProxy {
  const v = (raw ?? '').trim();
  if (v === '' || v === 'false' || v === '0') return false;
  if (v === 'true') return true;
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}

export function configureApp(app: INestApplication, opts: { trustProxy?: TrustProxy } = {}) {
  (app as NestExpressApplication).set('trust proxy', opts.trustProxy ?? parseTrustProxy(env().TRUST_PROXY));
  app.setGlobalPrefix('api/v1');
  app.use(cookieParser());
  app.use(asciiDigitQuery);
  app.useGlobalFilters(new HttpExceptionFilter());
  app.enableCors({ origin: env().WEB_ORIGIN, credentials: true });
}

/** Persian/Arabic digits in query values (page=۱, from=۱۴۰۵...) become ASCII before validation. */
export function asciiDigitQuery(req: { query?: unknown }, _res: unknown, next: () => void) {
  const q = req.query as Record<string, unknown> | undefined;
  if (q && typeof q === 'object') {
    const fixed: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(q)) fixed[k] = typeof v === 'string' ? toAsciiDigits(v) : v;
    Object.defineProperty(req, 'query', { value: fixed, writable: true, configurable: true, enumerable: true });
  }
  next();
}
