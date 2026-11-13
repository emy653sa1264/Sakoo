import { canTransition, type AccountStatus } from '../src/users/account-status';

const S: AccountStatus[] = ['unverified', 'pending_review', 'approved', 'rejected', 'suspended', 'blocked'];
const ALLOWED: Record<AccountStatus, AccountStatus[]> = {
  unverified: ['pending_review'],
  pending_review: ['approved', 'rejected', 'suspended', 'blocked'],
  rejected: ['pending_review', 'blocked'],
  approved: ['suspended', 'blocked'],
  suspended: ['approved', 'blocked'],
  blocked: ['approved'],
};

describe('canTransition', () => {
  for (const from of S) {
    for (const to of S) {
      const want = ALLOWED[from].includes(to);
      it(`${from} -> ${to} is ${want}`, () => {
        expect(canTransition(from, to)).toBe(want);
      });
    }
  }
});
