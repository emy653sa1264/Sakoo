import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { z } from 'zod';
import { DOCUMENT_TYPES, type DocumentType } from './document-requirements';
export const LISTED_STATUSES = ['uploaded', 'approved', 'rejected'] as const;

export class UploadUrlRequest {
  @ApiProperty({ enum: DOCUMENT_TYPES }) @IsIn(DOCUMENT_TYPES) type!: DocumentType;

  @ApiProperty({ description: 'Display name only (sanitised and truncated to 120 characters); never part of the storage key.' })
  @IsString() @MinLength(1) @MaxLength(255)
  fileName!: string;

  @ApiProperty({ description: 'Declared size in bytes; checked against the documents.limits setting and enforced by the upload policy.' })
  @IsInt() @Min(1)
  size!: number;

  @ApiProperty({ example: 'image/jpeg', description: 'Declared mime type; must be allowed for this document type by documents.limits.' })
  @IsString() @MinLength(1) @MaxLength(100)
  mime!: string;
}

export class PresignedUploadDto {
  @ApiProperty({ description: 'Upload endpoint for a multipart/form-data POST.' }) url!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' }, description: 'Form fields to send first, in order, followed by the `file` part. Valid 5 minutes.' })
  fields!: Record<string, string>;
}

export class UploadUrlResponseDto {
  @ApiProperty() documentId!: string;
  @ApiProperty({ type: PresignedUploadDto }) upload!: PresignedUploadDto;
}

export class DocumentSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: DOCUMENT_TYPES }) type!: DocumentType;
  @ApiProperty({ enum: LISTED_STATUSES }) status!: string;
  @ApiPropertyOptional({ description: 'Present only for a document rejected by staff.' }) rejectReason?: string;
}

export class DocumentCompletedDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: DOCUMENT_TYPES }) type!: DocumentType;
  @ApiProperty({ enum: ['uploaded', 'approved'] }) status!: string;
}

// Runtime shape guards: a response can only ever carry exactly these keys (no storage key, size, mime, owner...).
export const uploadUrlResponseSchema = z.strictObject({
  documentId: z.string().min(1),
  upload: z.strictObject({ url: z.string().min(1), fields: z.record(z.string(), z.string()) }),
});
export const documentSummarySchema = z.strictObject({
  id: z.string().min(1),
  type: z.enum(DOCUMENT_TYPES),
  status: z.enum(LISTED_STATUSES),
  rejectReason: z.string().optional(),
});
export const documentCompletedSchema = z.strictObject({
  id: z.string().min(1),
  type: z.enum(DOCUMENT_TYPES),
  status: z.enum(['uploaded', 'approved']),
});
