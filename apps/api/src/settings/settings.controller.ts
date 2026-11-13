import { Body, Controller, Get, Header, Param, Put } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { AppError } from '../common/errors';
import { Can } from '../rbac/can.decorator';
import { PUBLIC_KEYS, isSettingKey } from './setting-schemas';
import { AdminSettingsDto, PublicSettingsDto, SetSettingDto, SetSettingResultDto, VersionPolicyDto } from './settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('settings')
@Controller()
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('admin/settings')
  @Can('manage_settings')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'getAdminSettings', summary: 'All settings (effective values: stored or default)' })
  @ApiResponse({ status: 200, type: AdminSettingsDto })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_POLICY (role without manage_settings) | ACCOUNT_NOT_APPROVED' })
  async all(): Promise<AdminSettingsDto> {
    return (await this.settings.getAll()) as unknown as AdminSettingsDto;
  }

  @Put('admin/settings/:key')
  @Can('manage_settings')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'updateAdminSetting', summary: 'Replace one setting; responds with the stored, normalised value' })
  @ApiResponse({ status: 200, type: SetSettingResultDto })
  @ApiResponse({ status: 400, description: 'VALIDATION_FAILED (details.fields lists the offending paths)' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_POLICY | SETTING_READ_ONLY (otp.limits)' })
  @ApiResponse({ status: 404, description: 'SETTING_NOT_FOUND' })
  async update(@Param('key') key: string, @Body() body: SetSettingDto, @CurrentUser() user: AuthUser): Promise<SetSettingResultDto> {
    if (!isSettingKey(key)) throw new AppError('SETTING_NOT_FOUND', 404);
    const value = await this.settings.set(key, body.value, { id: user.id, role: user.role });
    return { key, value: value as Record<string, unknown> };
  }

  @Public()
  @Get('settings/public')
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({ operationId: 'getPublicSettings', summary: 'Public subset: document limits, contact info, app version policy' })
  @ApiResponse({ status: 200, type: PublicSettingsDto })
  async publicSettings(): Promise<PublicSettingsDto> {
    const out: Record<string, unknown> = {};
    for (const k of PUBLIC_KEYS) out[k] = await this.settings.get(k);
    return out as unknown as PublicSettingsDto;
  }

  @Public()
  @Get('app/version-policy')
  @Header('Cache-Control', 'public, max-age=60')
  @ApiOperation({ operationId: 'getAppVersionPolicy', summary: 'Minimum supported app build (PWA update gate)' })
  @ApiResponse({ status: 200, type: VersionPolicyDto })
  versionPolicy(): Promise<VersionPolicyDto> {
    return this.settings.getVersionPolicy();
  }
}
