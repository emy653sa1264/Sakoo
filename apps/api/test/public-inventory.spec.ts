import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ALLOW_UNAPPROVED } from '../src/auth/decorators/allow-unapproved.decorator';
import { IS_PUBLIC } from '../src/auth/decorators/public.decorator';
import { REGISTRATION_SCOPE } from '../src/auth/decorators/registration-scope.decorator';
import { ROLES_KEY } from '../src/auth/decorators/roles.decorator';
import { CAN_KEY } from '../src/rbac/can.decorator';

const SRC = resolve(__dirname, '../src');
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'ALL', 'OPTIONS', 'HEAD', 'SEARCH'];

interface Route {
  id: string;
  public: boolean;
  guarded: boolean; // carries @Roles or @Can on the handler or its class
  allowUnapproved: boolean; // @AllowUnapproved on the handler
  classAllowUnapproved: boolean; // @AllowUnapproved on the class (must never happen)
  registration?: string; // 'only' | 'either' from @RegistrationScope / @AcceptsRegistrationOrAccess (handler or class)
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
          allowUnapproved: Reflect.getMetadata(ALLOW_UNAPPROVED, handler) !== undefined,
          classAllowUnapproved: Reflect.getMetadata(ALLOW_UNAPPROVED, exported) !== undefined,
          registration: (Reflect.getMetadata(REGISTRATION_SCOPE, handler) ?? Reflect.getMetadata(REGISTRATION_SCOPE, exported)) as string | undefined,
          guarded: classGuarded || Reflect.getMetadata(ROLES_KEY, handler) !== undefined || Reflect.getMetadata(CAN_KEY, handler) !== undefined,
        });
      }
    }
  }
  return { routes, controllers, expectedControllers };
}

/** Authenticated self-service routes that are intentionally open to every signed-in role (no @Roles/@Can). */
const SELF_SERVICE_ALLOW_LIST = ['POST /auth/logout', 'POST /auth/logout-all', 'GET /auth/me'];

/** The only routes that accept a registration-scope token (in addition to a normal access token): the user's own documents. */
const REGISTRATION_ROUTES = ['DELETE /documents/:id', 'GET /documents', 'POST /documents/:id/complete', 'POST /documents/upload-url'];
/** Routes reachable ONLY with a registration-scope token ('only' mode): the registration steps after `start`. */
const REGISTRATION_ONLY_ROUTES = ['POST /registration/resend-otp', 'POST /registration/submit', 'POST /registration/verify-otp'];
/** The only routes opted out of the approved-by-default StatusGuard with @AllowUnapproved. */
const ALLOW_UNAPPROVED_ROUTES = ['GET /auth/me', 'GET /panel/dashboard', 'GET /profile', 'POST /auth/logout', 'POST /auth/logout-all', 'POST /registration/resubmit'];

describe('route inventory', () => {
  const { routes, controllers, expectedControllers } = scan();

  it('discovers every @Controller class under src, whatever the file is called', () => {
    expect(expectedControllers).toBeGreaterThanOrEqual(3);
    expect(controllers).toBe(expectedControllers);
  });

  it('only health, login, OTP request/verify, refresh, the public settings, the version policy and the geo/sports catalog reads, registration start and the dev-only fake-SMS read (registered only in development with the fake provider) bypass authentication; any new public route must be added here deliberately', () => {
    expect(routes.filter((r) => r.public).map((r) => r.id).sort()).toEqual(
      ['GET /app/version-policy', 'GET /dev/last-sms', 'GET /geo/provinces', 'GET /geo/provinces/:id/cities', 'GET /health', 'GET /settings/public', 'GET /sports', 'POST /auth/login', 'POST /auth/otp/request', 'POST /auth/otp/verify', 'POST /auth/refresh', 'POST /registration/start'].sort(),
    );
  });

  it('every non-public handler carries @Roles or @Can, or is on the explicit self-service allow-list, or is a registration-scope route', () => {
    const unguarded = routes.filter((r) => !r.public && !r.guarded && !r.registration).map((r) => r.id).sort();
    expect(unguarded).toEqual([...SELF_SERVICE_ALLOW_LIST].sort());
  });

  it('@AllowUnapproved is used by exactly six routes and never on a class', () => {
    expect(routes.filter((r) => r.allowUnapproved).map((r) => r.id).sort()).toEqual(ALLOW_UNAPPROVED_ROUTES);
    expect(routes.filter((r) => r.classAllowUnapproved)).toEqual([]);
  });

  it('only the four own-document routes accept a registration token, in "either" mode, with no @Roles/@Can and never public', () => {
    const reg = routes.filter((r) => r.registration === 'either');
    expect(reg.map((r) => r.id).sort()).toEqual(REGISTRATION_ROUTES);
    for (const r of reg) expect([r.id, r.registration, r.guarded, r.public]).toEqual([r.id, 'either', false, false]);
  });

  it('only the three registration steps are registration-token-only, with no @Roles/@Can and never public', () => {
    const only = routes.filter((r) => r.registration === 'only');
    expect(only.map((r) => r.id).sort()).toEqual(REGISTRATION_ONLY_ROUTES);
    for (const r of only) expect([r.id, r.guarded, r.public]).toEqual([r.id, false, false]);
  });
});
