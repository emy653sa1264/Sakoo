import { readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC } from '../src/auth/decorators/public.decorator';

const SRC = resolve(__dirname, '../src');
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'ALL', 'OPTIONS', 'HEAD', 'SEARCH'];

function controllerFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return controllerFiles(p);
    return name.endsWith('.controller.ts') ? [p] : [];
  });
}

/** Every route that bypasses the global JwtAuthGuard, as "METHOD /prefix/path". */
function publicRoutes(): string[] {
  const found: string[] = [];
  for (const file of controllerFiles(SRC)) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(file) as Record<string, unknown>;
    for (const exported of Object.values(mod)) {
      if (typeof exported !== 'function' || Reflect.getMetadata(PATH_METADATA, exported) === undefined) continue;
      const prefix = String(Reflect.getMetadata(PATH_METADATA, exported) ?? '');
      const classPublic = Reflect.getMetadata(IS_PUBLIC, exported) === true;
      for (const name of Object.getOwnPropertyNames(exported.prototype)) {
        const handler = (exported.prototype as Record<string, unknown>)[name];
        if (name === 'constructor' || typeof handler !== 'function') continue;
        const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
        if (method === undefined) continue;
        if (!classPublic && Reflect.getMetadata(IS_PUBLIC, handler) !== true) continue;
        const path = String(Reflect.getMetadata(PATH_METADATA, handler) ?? '');
        found.push(`${METHODS[method]} /${[prefix, path].join('/').split('/').filter(Boolean).join('/')}`);
      }
    }
  }
  return found.sort();
}

describe('@Public inventory', () => {
  it('only health, login, OTP request/verify and refresh bypass authentication; any new public route must be added here deliberately', () => {
    expect(publicRoutes()).toEqual(
      ['GET /health', 'POST /auth/login', 'POST /auth/otp/request', 'POST /auth/otp/verify', 'POST /auth/refresh'].sort(),
    );
  });
});
