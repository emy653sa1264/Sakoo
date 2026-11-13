import { ROLES, type Role } from '../src/users/account-status';
import { ACTIONS, SCOPES, grant, type Action, type Scope } from '../src/rbac/permissions';
import { can, needsAdminApproval, type ActorContext } from '../src/rbac/policy';

/**
 * LITERAL COPY of docs/v1.1/06-access-matrix.md (the document, not the code, is the source of truth).
 * Columns: هنرجو | مربی | مدیر باشگاه | شخص حقوقی | داور | ادمین. Each tick or cross is rendered as a scope;
 * the document's wording ("خودش", "هنرجویان خودش", ...) is mapped to the scope names below.
 */
const COLUMNS = ['student', 'trainer', 'club_manager', 'organization', 'referee', 'admin'] as const;
type Column = (typeof COLUMNS)[number];
const N = 'none' as const;
const V1_1: Record<string, Record<Column, Scope>> = {
  // مشاهدهٔ پروفایل هنرجو | خودش | هنرجویان خودش | هنرجویان باشگاه | هنرجویان تحت پوشش | ✗ | همه
  view_student_profile: { student: 'self', trainer: 'own_students', club_manager: 'club', organization: 'covered', referee: N, admin: 'all' },
  // ثبت جلسهٔ تمرین | ✗ | ✓ | ✗ | ✗ | ✗ | ✓
  log_training_session: { student: N, trainer: 'own_students', club_manager: N, organization: N, referee: N, admin: 'all' },
  // درخواست حکم | ✓ | ✗ | ✗ | ✗ | ✗ | ✓
  request_certificate: { student: 'self', trainer: N, club_manager: N, organization: N, referee: N, admin: 'all' },
  // صدور حکم | ✗ | ✗ | ✗ | ✗ | ✗ | ✓
  issue_certificate: { student: N, trainer: N, club_manager: N, organization: N, referee: N, admin: 'all' },
  // ثبت رأی داوری | ✗ | ✗ | ✗ | ✗ | ✓ | ✗
  cast_referee_vote: { student: N, trainer: N, club_manager: N, organization: N, referee: 'self', admin: N },
  // مشاهدهٔ هویت هنرجو در پروندهٔ داوری | ✗ | ✗ | ✗ | ✗ | ✗ | ✓
  view_student_identity_in_case: { student: N, trainer: N, club_manager: N, organization: N, referee: N, admin: 'all' },
  // ویرایش داده‌های مالی باشگاه | ✗ | ✗ | ✓ | ✓ | ✗ | ✓
  edit_club_finance: { student: N, trainer: N, club_manager: 'club', organization: 'organization', referee: N, admin: 'all' },
  // تأیید مدارک | ✗ | ✗ | ✗ | ✗ | ✗ | ✓
  approve_documents: { student: N, trainer: N, club_manager: N, organization: N, referee: N, admin: 'all' },
  // خروجی Excel گزارش | خودش | هنرجویان خودش | باشگاه خودش | سازمان خودش | آرای خودش | همه
  export_report: { student: 'self', trainer: 'own_students', club_manager: 'club', organization: 'organization', referee: 'self', admin: 'all' },
  // حذف حساب | خودش | با تأیید ادمین | با تأیید ادمین | با تأیید ادمین | با تأیید ادمین | ✓
  delete_account: { student: 'self', trainer: 'with_admin_approval', club_manager: 'with_admin_approval', organization: 'with_admin_approval', referee: 'with_admin_approval', admin: 'all' },
};
const END_USER = {
  student: 'student', trainer: 'trainer', club_manager: 'club_manager', organization: 'organization', referee: 'referee',
} as const satisfies Record<string, Role>;
type EndUserColumn = keyof typeof END_USER;
const END_USER_COLUMNS = Object.keys(END_USER) as EndUserColumn[];
const ORIGINAL_ACTIONS = Object.keys(V1_1) as Action[];
const MANAGE_ACTIONS: Action[] = ['manage_users', 'manage_settings', 'manage_catalog'];

/** Controller defaults (docs/08 §38 only names the admin roles). Unlisted cells are `none`. */
const STAFF: Record<string, Partial<Record<Action, Scope>>> = {
  super_admin: {
    view_student_profile: 'all', log_training_session: 'all', request_certificate: 'all', issue_certificate: 'all',
    view_student_identity_in_case: 'all', edit_club_finance: 'all', approve_documents: 'all', export_report: 'all', delete_account: 'all',
    manage_users: 'all', manage_settings: 'all', manage_catalog: 'all',
  },
  users_admin: { view_student_profile: 'all', approve_documents: 'all', delete_account: 'all', export_report: 'all', manage_users: 'all', manage_settings: 'all', manage_catalog: 'all' },
  finance_admin: { edit_club_finance: 'all', export_report: 'all' },
  judging_admin: { issue_certificate: 'all', view_student_identity_in_case: 'all', export_report: 'all', view_student_profile: 'all' },
  clubs_admin: { view_student_profile: 'all', export_report: 'all' },
  shop_admin: { export_report: 'all' },
  content_admin: { export_report: 'all' },
  support: { view_student_profile: 'all' },
};
const STAFF_ROLES = Object.keys(STAFF) as Role[];

/** The complete expected table (every Role x Action), derived only from the literals above. */
function expected(role: Role, action: Action): Scope {
  const col = END_USER_COLUMNS.find((c) => END_USER[c] === role);
  if (col) return MANAGE_ACTIONS.includes(action) ? 'none' : V1_1[action][col];
  return STAFF[role]?.[action] ?? 'none';
}

describe('RBAC policy table vs docs/v1.1/06 (10 actions x 6 columns = 60 cells)', () => {
  for (const action of ORIGINAL_ACTIONS) {
    for (const col of END_USER_COLUMNS) {
      it(`${action} / ${col} = ${V1_1[action][col]}`, () => {
        expect(grant(END_USER[col], action)).toBe(V1_1[action][col]);
      });
    }
    it(`${action} / admin column (super_admin) = ${V1_1[action].admin}`, () => {
      expect(grant('super_admin', action)).toBe(V1_1[action].admin);
    });
  }
  it('the literal copy covers exactly 10 actions and 6 columns', () => {
    expect(ORIGINAL_ACTIONS).toHaveLength(10);
    expect(COLUMNS).toHaveLength(6);
  });
});

describe('staff mappings (controller defaults), table by table', () => {
  it('the mapping covers all 8 staff roles and every end-user + staff role is a known Role', () => {
    expect([...STAFF_ROLES].sort()).toEqual(ROLES.filter((r) => !(Object.values(END_USER) as Role[]).includes(r)).sort());
  });
  for (const role of STAFF_ROLES) {
    it(`${role}: every action matches the default mapping`, () => {
      for (const action of ACTIONS) expect([role, action, grant(role, action)]).toEqual([role, action, STAFF[role][action] ?? 'none']);
    });
  }
  it('only super_admin among staff may log trainings or request certificates; nobody but the referee votes', () => {
    for (const role of STAFF_ROLES.filter((r) => r !== 'super_admin')) {
      for (const a of ['cast_referee_vote', 'request_certificate', 'log_training_session'] as const) expect(grant(role, a)).toBe('none');
    }
    for (const role of ROLES) expect(grant(role, 'cast_referee_vote') !== 'none').toBe(role === 'referee');
  });
  it('the referee scope is blind: no identity access for any end-user role', () => {
    for (const col of END_USER_COLUMNS) expect(grant(END_USER[col], 'view_student_identity_in_case')).toBe('none');
  });
  it('manage_* actions are staff only (super_admin and users_admin)', () => {
    for (const col of END_USER_COLUMNS) for (const a of MANAGE_ACTIONS) expect(grant(END_USER[col], a)).toBe('none');
    for (const a of MANAGE_ACTIONS) {
      expect(grant('super_admin', a)).toBe('all');
      expect(grant('users_admin', a)).toBe('all');
      for (const r of ['finance_admin', 'shop_admin', 'clubs_admin', 'judging_admin', 'content_admin', 'support'] as const) expect(grant(r, a)).toBe('none');
    }
  });
});

describe('exhaustive coverage and mutation reasoning', () => {
  const mismatches = (g: (r: Role, a: Action) => Scope) => {
    const bad: string[] = [];
    for (const role of ROLES) for (const action of ACTIONS) if (g(role, action) !== expected(role, action)) bad.push(`${role}/${action}`);
    return bad;
  };

  it('has 13 distinct actions and every Role x Action is defined with a known scope', () => {
    expect(ACTIONS).toHaveLength(13);
    expect(new Set(ACTIONS).size).toBe(13);
    for (const role of ROLES) for (const action of ACTIONS) expect(SCOPES).toContain(grant(role, action));
  });
  it('the real table has no mismatch against the document-derived expectation', () => {
    expect(mismatches(grant)).toEqual([]);
  });
  it('flipping ANY single cell to ANY other scope is detected (13 x 13 x 7 mutations)', () => {
    let mutations = 0;
    for (const role of ROLES) {
      for (const action of ACTIONS) {
        for (const other of SCOPES) {
          if (other === grant(role, action)) continue;
          mutations += 1;
          const mutated = (r: Role, a: Action): Scope => (r === role && a === action ? other : grant(r, a));
          expect(mismatches(mutated)).toEqual([`${role}/${action}`]);
        }
      }
    }
    expect(mutations).toBe(ROLES.length * ACTIONS.length * (SCOPES.length - 1));
  });
});

describe('can()', () => {
  const me = (role: Role, extra: Partial<ActorContext> = {}) => ({ role, id: 'u1', ...extra });

  it('none is always false, even with a matching target', () => {
    expect(can(me('student'), 'issue_certificate', { ownerId: 'u1' })).toBe(false);
    expect(can(me('referee'), 'view_student_identity_in_case', { ownerId: 'u1', clubId: 'c', orgId: 'o', coachId: 'u1' })).toBe(false);
  });
  it('all is true with or without a target', () => {
    expect(can(me('super_admin'), 'issue_certificate')).toBe(true);
    expect(can(me('support'), 'view_student_profile', { ownerId: 'x' })).toBe(true);
  });
  it('self compares the owner to the caller', () => {
    expect(can(me('student'), 'view_student_profile', { ownerId: 'u1' })).toBe(true);
    expect(can(me('student'), 'view_student_profile', { ownerId: 'u2' })).toBe(false);
    expect(can(me('student'), 'view_student_profile')).toBe(false);
    expect(can(me('student'), 'view_student_profile', {})).toBe(false);
  });
  it('own_students compares the coach to the caller', () => {
    expect(can(me('trainer'), 'log_training_session', { coachId: 'u1' })).toBe(true);
    expect(can(me('trainer'), 'log_training_session', { coachId: 'u2' })).toBe(false);
    expect(can(me('trainer'), 'log_training_session', { ownerId: 'u1' })).toBe(false);
    expect(can(me('trainer'), 'log_training_session')).toBe(false);
  });
  it('club compares the club; an undefined club never matches an undefined target club', () => {
    expect(can(me('club_manager', { clubId: 'c1' }), 'view_student_profile', { clubId: 'c1' })).toBe(true);
    expect(can(me('club_manager', { clubId: 'c1' }), 'view_student_profile', { clubId: 'c2' })).toBe(false);
    expect(can(me('club_manager'), 'view_student_profile', {})).toBe(false);
    expect(can(me('club_manager'), 'view_student_profile', { clubId: 'c1' })).toBe(false);
    expect(can(me('club_manager', { clubId: 'c1' }), 'edit_club_finance', { clubId: 'c1' })).toBe(true);
  });
  it('organization and covered compare the organisation', () => {
    expect(can(me('organization', { orgId: 'o1' }), 'edit_club_finance', { orgId: 'o1' })).toBe(true);
    expect(can(me('organization', { orgId: 'o1' }), 'edit_club_finance', { orgId: 'o2' })).toBe(false);
    expect(can(me('organization', { orgId: 'o1' }), 'view_student_profile', { orgId: 'o1' })).toBe(true);
    expect(can(me('organization', { orgId: 'o1' }), 'view_student_profile', { orgId: 'o2' })).toBe(false);
    expect(can(me('organization'), 'view_student_profile', {})).toBe(false);
  });
  it('with_admin_approval is never directly allowed; needsAdminApproval names exactly those cells', () => {
    for (const role of ['trainer', 'club_manager', 'organization', 'referee'] as const) {
      expect(can(me(role), 'delete_account', { ownerId: 'u1' })).toBe(false);
      expect(needsAdminApproval(role, 'delete_account')).toBe(true);
    }
    expect(needsAdminApproval('student', 'delete_account')).toBe(false);
    expect(can(me('student'), 'delete_account', { ownerId: 'u1' })).toBe(true);
    for (const role of ROLES) for (const a of ACTIONS) expect(needsAdminApproval(role, a)).toBe(grant(role, a) === 'with_admin_approval');
  });
});

describe('can() hardening and PII roles', () => {
  it('ignores inherited relation fields (prototype pollution)', () => {
    const proto = Object.prototype as Record<string, unknown>;
    proto.ownerId = 'u1';
    proto.coachId = 'u1';
    try {
      expect(can({ role: 'student', id: 'u1' }, 'view_student_profile', {})).toBe(false);
      expect(can({ role: 'trainer', id: 'u1' }, 'log_training_session', {})).toBe(false);
      expect(can({ role: 'student', id: 'u1' }, 'view_student_profile', { ownerId: 'u1' })).toBe(true);
    } finally {
      delete proto.ownerId;
      delete proto.coachId;
    }
  });
  it('FULL_PII_ROLES is exactly super_admin and users_admin', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { FULL_PII_ROLES } = require('../src/rbac/permissions') as { FULL_PII_ROLES: readonly Role[] };
    expect([...FULL_PII_ROLES]).toEqual(['super_admin', 'users_admin']);
  });
});
