import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Equals, IsBoolean, IsIn, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { REGISTRATION_ROLES } from '../registration.rules';

/**
 * Shape and size checks only. Semantic rules (checksum, strength, geo, per-role fields) live in RegistrationService so
 * every failure is reported as VALIDATION_FAILED with `details.fields`; digits are normalised there first.
 */
export class StartRegistrationRequest {
  @ApiProperty({ enum: REGISTRATION_ROLES, description: 'Staff roles cannot self-register.' })
  @IsIn(REGISTRATION_ROLES) role!: (typeof REGISTRATION_ROLES)[number];

  @ApiProperty({ minLength: 2, maxLength: 50 }) @IsString() @MaxLength(200) firstName!: string;
  @ApiProperty({ minLength: 2, maxLength: 50 }) @IsString() @MaxLength(200) lastName!: string;
  @ApiProperty({ description: 'Iranian national ID; Persian/Arabic digits accepted, stored as Latin.' }) @IsString() @MaxLength(40) nationalId!: string;
  @ApiProperty({ example: '1995-03-21', description: 'Gregorian ISO date; age 5 to 100.' }) @IsString() @MaxLength(40) birthDate!: string;
  @ApiProperty({ enum: ['male', 'female'] }) @IsIn(['male', 'female']) gender!: 'male' | 'female';
  @ApiProperty({ example: '09123456789' }) @IsString() @MaxLength(40) mobile!: string;
  @ApiProperty({ description: 'At least 8 characters with a letter and a digit.' }) @IsString() @MaxLength(512) password!: string;
  @ApiProperty() @IsString() @MaxLength(512) passwordConfirm!: string;
  @ApiProperty() @IsString() @MaxLength(64) provinceId!: string;
  @ApiProperty({ description: 'Must belong to provinceId.' }) @IsString() @MaxLength(64) cityId!: string;
  @ApiProperty({ description: 'Must be an active sport.' }) @IsString() @MaxLength(64) sportId!: string;
  @ApiProperty({ enum: [true] }) @IsBoolean() @Equals(true) acceptTerms!: true;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description:
      'Per-role fields (v1.1 10 section 5-3). student: clubName?. trainer: level, yearsOfExperience (0-70), clubName?. ' +
      'club_manager: clubName, licenseNumber, licenseIssuedAt, licenseExpiresAt (future) as ISO dates. ' +
      'organization: legalName, nationalEntityId (11 digits), registrationNumber, representativeName, representativeTitle. ' +
      'referee: level, yearsOfExperience, refereeCertificateNumber. Unknown keys are refused.',
  })
  @IsOptional()
  @IsObject()
  roleFields?: Record<string, unknown>;
}

export class StartRegistrationResponseDto {
  @ApiProperty({ description: 'Registration-scope bearer token for the OTP, document and submit steps.' }) registrationToken!: string;
  @ApiProperty({ example: 3600 }) expiresInSeconds!: number;
}

export class VerifyRegistrationOtpRequest {
  @ApiProperty({ example: '123456' }) @IsString() @MaxLength(32) code!: string;
}

export class VerifyRegistrationOtpResponseDto {
  @ApiProperty({ enum: [true] }) verified!: true;
}

export class ResendRegistrationOtpResponseDto {
  @ApiProperty() expiresInSeconds!: number;
  @ApiProperty() resendAfterSeconds!: number;
}

export class RegistrationStatusResponseDto {
  @ApiProperty({ enum: ['pending_review', 'approved'], description: 'approved only for students (immediate approval).' })
  status!: 'pending_review' | 'approved';
}
