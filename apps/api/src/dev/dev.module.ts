import { Module, type DynamicModule } from '@nestjs/common';
import { SmsModule } from '../sms/sms.module';
import { DevSmsController } from './dev-sms.controller';

/** Same effective defaults as loadEnv (NODE_ENV=development, SMS_PROVIDER=fake). Anything else, production above all, disables the dev routes. */
export function devRoutesEnabled(env: { NODE_ENV?: string; SMS_PROVIDER?: string }): boolean {
  return (env.NODE_ENV ?? 'development') === 'development' && (env.SMS_PROVIDER ?? 'fake') === 'fake';
}

@Module({})
export class DevModule {
  /** Registers the dev controller ONLY when NODE_ENV=development and SMS_PROVIDER=fake; otherwise an empty module (route does not exist). */
  static register(env: { NODE_ENV?: string; SMS_PROVIDER?: string }): DynamicModule {
    const on = devRoutesEnabled(env);
    return { module: DevModule, imports: on ? [SmsModule] : [], controllers: on ? [DevSmsController] : [] };
  }
}
