import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC } from '../src/auth/decorators/public.decorator';
import { ROLES_KEY } from '../src/auth/decorators/roles.decorator';
import { CAN_KEY } from '../src/rbac/can.decorator';

const SRC = resolve(__dirname, '../src');
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'ALL', 'OPTIONS', 'HEAD', 'SEARCH'];

interface Route {
  id: string;
  public: boolean;
  guarded: boolean; // carries @Roles or @Can on the handler or its class
}

/** Every .ts file under src that declares a controller, found by content (not by file name). */
function filesWithControllers(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return filesWithControllers(p);
    return name.endsWith('.ts') && /^\s*@Controller\(/m.test(readFileSync(p, 'utf8')) ? [p] : [];
  });
}

function scan(): { routes: Route[]; controllers: number; expectedControllers: number } {
  const routes: Route[] = [];
  let controllers = 0;
  let expectedControllers = 0;
  for (const file of filesWithControllers(SRC)) {
    expectedControllers += (readFileSync(file, 'utf8').match(/^\s*@Controller\(/gm) ?? []).length;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(file) as Record<string, unknown>;
    for (const exported of Object.values(mod)) {
      if (typeof exported !== 'function' || Reflect.getMetadata(PATH_METADATA, exported) === undefined) continue;
      controllers += 1;
      const prefix = String(Reflect.getMetadata(PATH_METADATA, exported) ?? '');
      const classPublic = Reflect.getMetadata(IS_PUBLIC, exported) === true;
      const classGuarded = Reflect.getMetadata(ROLES_KEY, exported) !== undefined || Reflect.getMetadata(CAN_KEY, exported) !== undefined;
      for (const name of Object.getOwnPropertyNames(exported.prototype)) {
        const handler = (exported.prototype as Record<string, unknown>)[name];
        if (name === 'constructor' || typeof handler !== 'function') continue;
        const method = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
        if (method === undefined) continue;
        const path = String(Reflect.getMetadata(PATH_METADATA, handler) ?? '');
        routes.push({
          id: `${METHODS[method]} /${[prefix, path].join('/').split('/').filter(Boolean).join('/')}`,
          public: classPublic || Reflect.getMetadata(IS_PUBLIC, handler) === true,
          guarded: classGuarded || Reflect.getMetadata(ROLES_KEY, handler) !== undefined || Reflect.getMetadata(CAN_KEY, handler) !== undefined,
        });
      }
    }
  }
  return { routes, controllers, expectedControllers };
}

/** Authenticated self-service routes that are intentionally open to every signed-in role (no @Roles/@Can). */
const SELF_SERVICE_ALLOW_LIST = ['POST /auth/logout', 'POST /auth/logout-all', 'GET /auth/me'];

describe('route inventory', () => {
  const { routes, controllers, expectedControllers } = scan();

  it('discovers every @Controller class under src, whatever the file is called', () => {
    expect(expectedControllers).toBeGreaterThanOrEqual(3);
    expect(controllers).toBe(expectedControllers);
  });

  it('only health, login, OTP request/verify, refresh, the public settings, the version policy and the geo/sports catalog reads bypass authentication; any new public route must be added here deliberately', () => {
    expect(routes.filter((r) => r.public).map((r) => r.id).sort()).toEqual(
      ['GET /app/version-policy', 'GET /geo/provinces', 'GET /geo/provinces/:id/cities', 'GET /health', 'GET /settings/public', 'GET /sports', 'POST /auth/login', 'POST /auth/otp/request', 'POST /auth/otp/verify', 'POST /auth/refresh'].sort(),
    );
  });

  it('every non-public handler carries @Roles or @Can, or is on the explicit self-service allow-list', () => {
    const unguarded = routes.filter((r) => !r.public && !r.guarded).map((r) => r.id).sort();
    expect(unguarded).toEqual([...SELF_SERVICE_ALLOW_LIST].sort());
  });
});
