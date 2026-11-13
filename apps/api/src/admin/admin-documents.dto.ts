import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { DOCUMENT_TYPES } from '../documents/document-requirements';

const HEX24 = /^[0-9a-f]{24}$/;
const REVIEW_STATUSES = ['uploaded', 'approved', 'rejected'] as const;
const QUEUE_ROLES = ['student', 'trainer', 'club_manager', 'organization', 'referee'] as const;

const trim = ({ value }: { value: unknown }): unknown => (typeof value === 'string' ? value.trim() : value);
/** `?x=a` and `?x=a&x=b` and `?x[]=a` all become arrays. */
const toArray = ({ value }: { value: unknown }): unknown => (value === undefined ? value : Array.isArray(value) ? value : [value]);
const toInt = ({ value }: { value: unknown }): unknown => (typeof value === 'string' && /^\d{1,6}$/.test(value) ? Number(value) : value);

export class DocumentQueueQueryDto {
  @ApiPropertyOptional({ enum: REVIEW_STATUSES, default: 'uploaded' }) @IsOptional() @IsIn(REVIEW_STATUSES as readonly string[]) status?: string;
  @ApiPropertyOptional({ enum: QUEUE_ROLES, description: 'Role of the document owner' }) @IsOptional() @IsIn(QUEUE_ROLES as readonly string[]) role?: string;
  @ApiPropertyOptional({ type: [String], description: 'OR within the list; 24-hex province ids of the owner' })
  @IsOptional() @Transform(toArray) @IsArray() @ArrayMaxSize(50) @Matches(HEX24, { each: true }) provinceId?: string[];
  @ApiPropertyOptional({ type: [String], description: 'OR within the list; 24-hex sport ids of the owner' })
  @IsOptional() @Transform(toArray) @IsArray() @ArrayMaxSize(50) @Matches(HEX24, { each: true }) sportId?: string[];
  @ApiPropertyOptional({ minimum: 1, default: 1 }) @IsOptional() @Transform(toInt) @IsInt() @Min(1) @Max(10_000) page?: number;
  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 }) @IsOptional() @Transform(toInt) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

export class DocumentQueueOwnerDto {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() role!: string;
  @ApiProperty({ description: 'Owner account status' }) status!: string;
  @ApiPropertyOptional() provinceId?: string;
  @ApiPropertyOptional() sportId?: string;
}

export class DocumentQueueItemDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: DOCUMENT_TYPES }) type!: string;
  @ApiProperty({ enum: REVIEW_STATUSES }) status!: string;
  @ApiPropertyOptional({ format: 'date-time' }) uploadedAt?: string;
  @ApiPropertyOptional({ format: 'date-time' }) reviewedAt?: string;
  @ApiPropertyOptional({ description: 'Present for rejected documents' }) rejectReason?: string;
  @ApiProperty({ type: DocumentQueueOwnerDto }) owner!: DocumentQueueOwnerDto;
}

export class DocumentQueueResultDto {
  @ApiProperty({ type: [DocumentQueueItemDto], description: 'Oldest upload first' }) items!: DocumentQueueItemDto[];
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

export class DocumentUrlDto {
  @ApiProperty({ description: 'Short-lived signed download URL (attachment). Never store or log it.' }) url!: string;
  @ApiProperty({ example: 300 }) expiresInSeconds!: number;
}

export class DocumentReviewResultDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: DOCUMENT_TYPES }) type!: string;
  @ApiProperty({ enum: ['approved', 'rejected'] }) status!: string;
  @ApiProperty({ description: 'Owner account status after this review' }) accountStatus!: string;
}

export class RejectDocumentDto {
  @ApiProperty({ minLength: 5, maxLength: 500, description: 'Shown to the owner' })
  @Transform(trim) @IsString() @MinLength(5) @MaxLength(500) reason!: string;
}
