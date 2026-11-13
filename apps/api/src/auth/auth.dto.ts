import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { ACCOUNT_STATUSES, ROLES } from '../users/account-status';

export class RefreshRequest {
  @ApiPropertyOptional({ description: 'Refresh token. Ignored for web clients, which send it as the sakko_rt cookie.' })
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  refreshToken?: string;
}

export class SessionUserDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ROLES }) role!: string;
  @ApiProperty({ enum: ACCOUNT_STATUSES }) status!: string;
  @ApiPropertyOptional({ description: 'Why the account is rejected / suspended / blocked (staff-written); present only in those states.' }) statusReason?: string;
  @ApiPropertyOptional() firstName?: string;
  @ApiPropertyOptional() lastName?: string;
}

export class AuthResponseDto {
  @ApiPropertyOptional({ description: 'Omitted for x-sakko-client: web (HttpOnly cookie instead).' }) accessToken?: string;
  @ApiPropertyOptional({ description: 'Omitted for x-sakko-client: web (HttpOnly cookie instead).' }) refreshToken?: string;
  @ApiProperty({ description: 'Access token lifetime in seconds.' }) expiresIn!: number;
  @ApiProperty({ type: SessionUserDto }) user!: SessionUserDto;
}

/**
 * Type checks and a payload guard only. Shape rules (checksum, empty or > 128 chars) are NOT validated here: they
 * are answered with the same generic 401 as a wrong password, so the DTO's caps are deliberately above them.
 */
export class LoginRequest {
  @ApiProperty({ description: 'Iranian national ID (Persian/Arabic digits accepted).' })
  @IsString()
  @MaxLength(64)
  nationalId!: string;

  @ApiProperty({ description: 'Account password.' })
  @IsString()
  @MaxLength(512)
  password!: string;
}

export class OtpRequestRequest {
  @ApiProperty({ example: '09123456789' })
  @IsString()
  @MaxLength(40)
  mobile!: string;

  @ApiProperty({ enum: ['login'], description: 'Only login is available on this public route.' })
  @IsIn(['login'])
  purpose!: 'login';
}

export class OtpRequestResponseDto {
  @ApiProperty() expiresInSeconds!: number;
  @ApiProperty() resendAfterSeconds!: number;
}

export class OtpVerifyRequest {
  @ApiProperty({ example: '09123456789' })
  @IsString()
  @MaxLength(40)
  mobile!: string;

  @ApiProperty({ enum: ['login'] })
  @IsIn(['login'])
  purpose!: 'login';

  @ApiProperty({ example: '123456' })
  @IsString()
  @MaxLength(32)
  code!: string;
}
