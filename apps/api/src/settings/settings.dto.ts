import { ApiProperty } from '@nestjs/swagger';
import { IsDefined } from 'class-validator';

const OBJ = { type: 'object', additionalProperties: true } as const;

export class SetSettingDto {
  @ApiProperty({ description: 'The new value; its shape depends on the key and is validated strictly', type: 'object', additionalProperties: true })
  @IsDefined()
  value!: unknown;
}

export class SetSettingResultDto {
  @ApiProperty() key!: string;
  @ApiProperty(OBJ) value!: Record<string, unknown>;
}

export class AdminSettingsDto {
  @ApiProperty({ ...OBJ, description: 'DocumentType -> { maxBytes, mime[] }' }) 'documents.limits'!: Record<string, unknown>;
  @ApiProperty({ ...OBJ, description: 'Read-only display of the OTP limits' }) 'otp.limits'!: Record<string, unknown>;
  @ApiProperty({ ...OBJ, description: '{ quietHours: { start, end }, perTemplate: { SMS-01..SMS-15: { enabled, dailyCap } } }' }) 'sms.limits'!: Record<string, unknown>;
  @ApiProperty({ ...OBJ, description: 'SMS-01..SMS-15 -> template text' }) 'sms.templates'!: Record<string, unknown>;
  @ApiProperty({ ...OBJ, description: 'Public contact details (strings, may be empty)' }) 'contact.info'!: Record<string, unknown>;
  @ApiProperty({ ...OBJ, description: '{ minSupportedBuild }' }) 'app.versionPolicy'!: Record<string, unknown>;
}

export class PublicSettingsDto {
  @ApiProperty(OBJ) 'documents.limits'!: Record<string, unknown>;
  @ApiProperty(OBJ) 'contact.info'!: Record<string, unknown>;
  @ApiProperty(OBJ) 'app.versionPolicy'!: Record<string, unknown>;
}

export class VersionPolicyDto {
  @ApiProperty({ type: Number }) minSupportedBuild!: number;
}
