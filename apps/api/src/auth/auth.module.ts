import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthTransport } from './auth-transport';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RegistrationScopeGuard } from './guards/registration-scope.guard';
import { RolesGuard } from './guards/roles.guard';
import { PoliciesGuard } from '../rbac/policies.guard';
import { StatusGuard } from './guards/status.guard';
import { NoopOtpSender, OTP_SENDER, OtpService } from './otp.service';
import { PasswordService } from './password.service';
import { SessionStore } from './session.store';
import { TokenService } from './token.service';

@Module({
  // Secrets are passed per call by TokenService (separate access/refresh secrets), never module-wide.
  imports: [UsersModule, JwtModule.register({})],
  controllers: [AuthController],
  providers: [
    TokenService,
    SessionStore,
    AuthTransport,
    AuthService,
    PasswordService,
    OtpService,
    // No-op until the SMS provider lands (Task 16); a real sender must be bound before production use.
    { provide: OTP_SENDER, useValue: NoopOtpSender },
    // Global guards run in this order: authenticate, registration scope, then role, then account status, then policy scope.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RegistrationScopeGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: StatusGuard },
    { provide: APP_GUARD, useClass: PoliciesGuard },
  ],
  // Task 15 (registration) and 16 (SMS) bind OTP_SENDER / reuse OtpService, PasswordService and the token/session pieces.
  exports: [TokenService, SessionStore, AuthTransport, AuthService, PasswordService, OtpService, OTP_SENDER, UsersModule],
})
export class AuthModule {}
