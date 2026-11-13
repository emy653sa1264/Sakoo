import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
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
  @ApiPropertyOptional() firstName?: string;
  @ApiPropertyOptional() lastName?: string;
}

export class AuthResponseDto {
  @ApiPropertyOptional({ description: 'Omitted for x-sakko-client: web (HttpOnly cookie instead).' }) accessToken?: string;
  @ApiPropertyOptional({ description: 'Omitted for x-sakko-client: web (HttpOnly cookie instead).' }) refreshToken?: string;
  @ApiProperty({ description: 'Access token lifetime in seconds.' }) expiresIn!: number;
  @ApiProperty({ type: SessionUserDto }) user!: SessionUserDto;
}
