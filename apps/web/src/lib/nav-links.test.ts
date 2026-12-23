import type { Role } from '@seko/shared';
import { SHARED_ROLE_PAGES } from '@/pages/clubs/routes';
import { NAV, NAV_FOOTER, MOBILE_TABS, ROLE_BASE } from '@/lib/nav';
import { ROLE_PAGES } from '@/routes/router';

const roles = Object.keys(ROLE_BASE) as Role[];
/** Absolute paths mounted outside the role areas (public layout, standalone routes). */
const TOP_LEVEL = ['/shop', '/challenges', '/game', '/courses', '/competitions', '/spaces', '/bookings'];

/** Placeholders that predate the marketplace (club-manager and organisation dashboards); new ones must not appear. */
const LEGACY_PLACEHOLDERS: Partial<Record<Role, string[]>> = {
  club_manager: ['/club/classes', '/club/programs', '/club/attendance', '/club/progress', '/club/finance', '/club/registrations', '/club/announcements'],
  legal_entity: ['/org/profile', '/org/members', '/org/coaches', '/org/classes', '/org/programs', '/org/performance', '/org/finance', '/org/access'],
};

describe('navigation has no dead links', () => {
  it.each(roles)('%s: every in-area nav item has a real page (no placeholder) and every other link is a known top-level route', (role) => {
    const base = ROLE_BASE[role];
    const items = [...NAV[role], ...(NAV_FOOTER[role] ?? []), ...MOBILE_TABS[role].filter((i) => !i.more)];
    const placeholders: string[] = [];
    const unknown: string[] = [];
    for (const item of items) {
      if (item.to === base || item.to.startsWith(`${base}/`)) {
        const rel = item.to.slice(base.length).replace(/^\//, '');
        if (!(ROLE_PAGES[role]?.[rel] ?? SHARED_ROLE_PAGES[rel])) placeholders.push(item.to);
      } else if (!TOP_LEVEL.includes(item.to)) unknown.push(item.to);
    }
    const legacy = LEGACY_PLACEHOLDERS[role] ?? [];
    expect({ placeholders: [...new Set(placeholders)].filter((p) => !legacy.includes(p)), unknown }).toEqual({ placeholders: [], unknown: [] });
  });

  it('owners reach their marketplace tools and admins reach every admin module', () => {
    const has = (role: Role, to: string) => NAV[role].some((i) => i.to === to);
    for (const r of ['coach', 'club_manager'] as Role[]) for (const p of ['spaces', 'bookings', 'offers', 'earnings']) expect(has(r, `${ROLE_BASE[r]}/${p}`)).toBe(true);
    for (const p of ['spaces', 'bookings', 'coupons', 'commission', 'analytics/financial', 'analytics/marketing']) expect(has('super_admin', `/admin/${p}`)).toBe(true);
    expect(has('super_admin', '/admin/settings') || (NAV_FOOTER.super_admin ?? []).some((i) => i.to === '/admin/settings')).toBe(true);
  });
});

it.each(roles)('%s can open the full menu on a phone', (role) => {
  expect(MOBILE_TABS[role].at(-1)?.more).toBe(true);
  // The few phone tabs never lead to a page that is not built yet.
  expect(MOBILE_TABS[role].map((i) => i.to).filter((to) => LEGACY_PLACEHOLDERS[role]?.includes(to))).toEqual([]);
});

describe('customer marketplace entries', () => {
  it.each(roles.filter((r) => r !== 'super_admin'))('%s can find spaces and reach «رزروهای من»', (role) => {
    const tos = NAV[role].map((i) => i.to);
    expect(tos).toContain('/spaces');
    expect(tos).toContain('/bookings');
    expect(new Set(tos).size).toBe(tos.length);
  });
  it('the super admin does not get customer booking links', () => {
    expect(NAV.super_admin.map((i) => i.to)).not.toContain('/bookings');
  });
});
