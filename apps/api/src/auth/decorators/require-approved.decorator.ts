import { SetMetadata } from '@nestjs/common';

export const REQUIRE_APPROVED = 'sakko:requireApproved';
/** Route needs an account with status `approved` (enforced by the global StatusGuard). */
export const RequireApproved = (): MethodDecorator & ClassDecorator => SetMetadata(REQUIRE_APPROVED, true);
