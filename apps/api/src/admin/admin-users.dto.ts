import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { ACCOUNT_STATUSES, ROLES } from '../users/account-status';

const HEX24 = /^[0-9a-f]{24}$/;
const trim = ({ value }: { value: unknown }): unknown => (typeof value === 'string' ? value.trim() : value);

/** POST body (never a query string: q and the ids are PII-adjacent). */
export class SearchUsersDto {
  @ApiPropertyOptional({ enum: ROLES }) @IsOptional() @IsIn(ROLES as string[]) role?: string;
  @ApiPropertyOptional({ enum: ACCOUNT_STATUSES }) @IsOptional() @IsIn(ACCOUNT_STATUSES as string[]) status?: string;
  @ApiPropertyOptional({ type: [String], description: 'OR within the list; 24-hex ids' })
  @IsOptional() @IsArray() @ArrayMaxSize(50) @Matches(HEX24, { each: true }) provinceIds?: string[];
  @ApiPropertyOptional({ type: [String], description: 'OR within the list; 24-hex ids' })
  @IsOptional() @IsArray() @ArrayMaxSize(100) @Matches(HEX24, { each: true }) cityIds?: string[];
  @ApiPropertyOptional({ type: [String], description: 'OR within the list; 24-hex ids' })
  @IsOptional() @IsArray() @ArrayMaxSize(50) @Matches(HEX24, { each: true }) sportIds?: string[];
  @ApiPropertyOptional({
    maxLength: 50,
    description:
      'Search text, at least 2 characters after normalisation. Digits only: mobile prefix and national-ID prefix; otherwise name prefix (first+last or last+first; Arabic/Persian letter variants, spaces and ZWNJ ignored).',
  })
  @IsOptional() @Transform(trim) @IsString() @MaxLength(50) q?: string;
  @ApiPropertyOptional({ minimum: 1, default: 1 }) @IsOptional() @IsInt() @Min(1) @Max(10_000) page?: number;
  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 }) @IsOptional() @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class RefNameDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}

export class UserListItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ enum: ROLES }) role!: string;
  @ApiProperty({ enum: ACCOUNT_STATUSES }) status!: string;
  @ApiProperty({ description: 'First 3 + **** + last 3 digits' }) maskedNationalId!: string;
  @ApiProperty({ description: 'Masked: 0912***4567' }) mobile!: string;
  @ApiProperty({ description: 'Province name, empty when unknown' }) province!: string;
  @ApiProperty({ description: 'City name, empty when unknown' }) city!: string;
  @ApiProperty({ description: 'Sport name, empty when unknown' }) sport!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class UserSearchResultDto {
  @ApiProperty({ type: [UserListItemDto] }) items!: UserListItemDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

export class UserDocumentItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() type!: string;
  @ApiProperty() status!: string;
  @ApiPropertyOptional() rejectReason?: string;
}

export class StatusHistoryItemDto {
  @ApiProperty({ enum: ACCOUNT_STATUSES }) from!: string;
  @ApiProperty({ enum: ACCOUNT_STATUSES }) to!: string;
  @ApiPropertyOptional() reason?: string;
  @ApiPropertyOptional({ description: 'Absent for system-driven transitions' }) actorName?: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class UserDetailDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ROLES }) role!: string;
  @ApiProperty({ enum: ACCOUNT_STATUSES }) status!: string;
  @ApiPropertyOptional({ description: 'Current rejection/suspension/block reason' }) statusReason?: string;
  @ApiProperty() firstName!: string;
  @ApiProperty() lastName!: string;
  @ApiProperty({ description: 'Full only for super_admin / users_admin (FULL_PII_ROLES); masked for any other role' }) nationalId!: string;
  @ApiProperty({ description: 'Full only for FULL_PII_ROLES; masked otherwise' }) mobile!: string;
  @ApiProperty({ description: 'YYYY-MM-DD' }) birthDate!: string;
  @ApiProperty() gender!: string;
  @ApiProperty({ type: RefNameDto, nullable: true }) province!: RefNameDto | null;
  @ApiProperty({ type: RefNameDto, nullable: true }) city!: RefNameDto | null;
  @ApiProperty({ type: RefNameDto, nullable: true }) sport!: RefNameDto | null;
  @ApiProperty({ type: 'object', additionalProperties: true, description: 'Role-specific profile fields' }) profile!: Record<string, unknown>;
  @ApiProperty({ type: [UserDocumentItemDto] }) documents!: UserDocumentItemDto[];
  @ApiProperty({ type: [StatusHistoryItemDto], description: 'Newest first' }) statusHistory!: StatusHistoryItemDto[];
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiPropertyOptional({ format: 'date-time' }) lastLoginAt?: string;
}

export const ADMIN_STATUS_TARGETS = ['approved', 'rejected', 'suspended', 'blocked'] as const;

export class ChangeStatusDto {
  @ApiProperty({ enum: ADMIN_STATUS_TARGETS }) @IsIn(ADMIN_STATUS_TARGETS as readonly string[]) to!: string;
  @ApiPropertyOptional({ maxLength: 500, description: 'Required (non-empty) for rejected, suspended, blocked and for lifting a block' })
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) reason?: string;
}

export class PatchUserDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(60) firstName?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(60) lastName?: string;
  @ApiPropertyOptional({ description: 'YYYY-MM-DD' }) @IsOptional() @IsString() @MaxLength(10) birthDate?: string;
  @ApiPropertyOptional({ enum: ['male', 'female'] }) @IsOptional() @IsIn(['male', 'female']) gender?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(HEX24) provinceId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(HEX24) cityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(HEX24) sportId?: string;
}
