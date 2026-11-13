import { SetMetadata } from '@nestjs/common';
import type { AccountStatus } from '../../users/account-status';

export const ALLOW_UNAPPROVED = 'sakko:allowUnapproved';
/**
 * Opts a route out of the default "account must be approved" rule of the global StatusGuard.
 * Without arguments any status that reaches the guard is accepted; pass statuses to narrow it
 * (e.g. 'pending_review', 'rejected'). Use ONLY for self-service routes (session end, own limited view).
 */
export const AllowUnapproved = (...statuses: AccountStatus[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_UNAPPROVED, statuses.length ? statuses : true);
