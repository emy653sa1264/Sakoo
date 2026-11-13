import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'sakko:isPublic';
/** Opts a route out of the global JwtAuthGuard. */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC, true);
