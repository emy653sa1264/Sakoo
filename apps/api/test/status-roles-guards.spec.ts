import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../src/common/errors';
import { AllowUnapproved } from '../src/auth/decorators/allow-unapproved.decorator';
import { Public } from '../src/auth/decorators/public.decorator';
import { Roles } from '../src/auth/decorators/roles.decorator';
import { RolesGuard } from '../src/auth/guards/roles.guard';
import { StatusGuard } from '../src/auth/guards/status.guard';
import type { AccountStatus, Role } from '../src/users/account-status';

function ctx(Cls: new () => object, handler: string, user?: { role: Role; status: AccountStatus }): ExecutionContext {
  return {
    getHandler: () => (Cls.prototype as Record<string, () => void>)[handler],
    getClass: () => Cls,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}
const verdict = (fn: () => unknown): string => {
  try {
    fn();
    return 'allow';
  } catch (e) {
    return e instanceof AppError ? `${e.code}:${e.status}` : 'other';
  }
};

describe('StatusGuard: approved by default', () => {
  class C {
    plain() {}
    @AllowUnapproved() any() {}
    @AllowUnapproved('pending_review', 'rejected') limited() {}
    @Public() pub() {}
  }
  const guard = new StatusGuard(new Reflector());
  const as = (handler: string, status: AccountStatus) => verdict(() => guard.canActivate(ctx(C, handler, { role: 'student', status })));

  it('an undecorated route needs status approved (default-approved proof)', () => {
    expect(as('plain', 'approved')).toBe('allow');
    for (const s of ['unverified', 'pending_review', 'rejected', 'suspended', 'blocked'] as const) expect(as('plain', s)).toBe('ACCOUNT_NOT_APPROVED:403');
  });
  it('@AllowUnapproved() accepts every status; with a list only those (and approved)', () => {
    for (const s of ['unverified', 'pending_review', 'rejected', 'approved'] as const) expect(as('any', s)).toBe('allow');
    expect(as('limited', 'pending_review')).toBe('allow');
    expect(as('limited', 'rejected')).toBe('allow');
    expect(as('limited', 'approved')).toBe('allow');
    expect(as('limited', 'unverified')).toBe('ACCOUNT_NOT_APPROVED:403');
  });
  it('@Public routes are skipped; a missing user on a protected route is 401', () => {
    expect(verdict(() => guard.canActivate(ctx(C, 'pub')))).toBe('allow');
    expect(verdict(() => guard.canActivate(ctx(C, 'plain')))).toBe('UNAUTHORIZED:401');
  });
});

describe('RolesGuard: class and method @Roles intersect', () => {
  @Roles('student')
  class OnlyStudent {
    @Roles('trainer') both() {}
    inherit() {}
  }
  @Roles('student', 'trainer')
  class AB {
    @Roles('trainer', 'referee') bc() {}
  }
  @Roles('student')
  class Plain {
    plain() {}
  }
  class NoClass {
    @Roles('referee') m() {}
    none() {}
  }
  const guard = new RolesGuard(new Reflector());
  const run = (C: new () => object, h: string, role: Role) => verdict(() => guard.canActivate(ctx(C, h, { role, status: 'approved' })));

  it('class student + method trainer allows nobody', () => {
    for (const r of ['student', 'trainer', 'referee', 'super_admin'] as const) expect(run(OnlyStudent, 'both', r)).toBe('FORBIDDEN_ROLE:403');
  });
  it('class [student,trainer] + method [trainer,referee] allows only trainer', () => {
    expect(run(AB, 'bc', 'trainer')).toBe('allow');
    for (const r of ['student', 'referee', 'club_manager'] as const) expect(run(AB, 'bc', r)).toBe('FORBIDDEN_ROLE:403');
  });
  it('a single level behaves as before', () => {
    expect(run(Plain, 'plain', 'student')).toBe('allow');
    expect(run(Plain, 'plain', 'trainer')).toBe('FORBIDDEN_ROLE:403');
    expect(run(NoClass, 'm', 'referee')).toBe('allow');
    expect(run(NoClass, 'm', 'student')).toBe('FORBIDDEN_ROLE:403');
    expect(run(NoClass, 'none', 'student')).toBe('allow');
    expect(run(OnlyStudent, 'inherit', 'student')).toBe('allow');
    expect(run(OnlyStudent, 'inherit', 'trainer')).toBe('FORBIDDEN_ROLE:403');
  });
});
