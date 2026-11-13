import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { SmsModule } from '../sms/sms.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthTransport } from './auth-transport';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RegistrationScopeGuard } from './guards/registration-scope.guard';
import { RolesGuard } from './guards/roles.guard';
import { PoliciesGuard } from '../rbac/policies.guard';
import { StatusGuard } from './guards/status.guard';
import { OTP_SENDER, OtpService } from './otp.service';
import { PasswordService } from './password.service';
import { SessionStore } from './session.store';
import { TokenService } from './token.service';

@Module({
  // Secrets are passed per call by TokenService (separate access/refresh secrets), never module-wide.
  imports: [SmsModule /* binds OTP_SENDER */, UsersModule, JwtModule.register({})],
  controllers: [AuthController],
  providers: [
    TokenService,
    SessionStore,
    AuthTransport,
    AuthService,
    PasswordService,
    OtpService,
    // Global guards run in this order: authenticate, registration scope, then role, then account status, then policy scope.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RegistrationScopeGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: StatusGuard },
    { provide: APP_GUARD, useClass: PoliciesGuard },
  ],
  // Task 15 (registration) and 16 (SMS) bind OTP_SENDER / reuse OtpService, PasswordService and the token/session pieces.
  exports: [TokenService, SessionStore, AuthTransport, AuthService, PasswordService, OtpService, SmsModule, UsersModule],
})
export class AuthModule {}
