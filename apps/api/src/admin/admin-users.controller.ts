import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthedRequest, AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Can } from '../rbac/can.decorator';
import { AdminUsersService } from './admin-users.service';
import { ChangeStatusDto, PatchUserDto, SearchUsersDto, UserDetailDto, UserSearchResultDto } from './admin-users.dto';

/** Every response here can carry PII: never cacheable. No national ID or mobile ever travels in a URL (search is a POST body). */
@ApiTags('admin-users')
@Controller('admin/users')
@Can('manage_users')
export class AdminUsersController {
  constructor(private readonly svc: AdminUsersService) {}

  @Post('search')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @ApiOperation({ operationId: 'searchAdminUsers', summary: 'Search users (POST so that q never appears in a URL). National ID and mobile are masked.' })
  @ApiResponse({ status: 200, type: UserSearchResultDto })
  @ApiResponse({ status: 400, description: 'VALIDATION_FAILED (details.fields: q shorter than 2 characters, bad ids, pageSize > 100, ...)' })
  @ApiResponse({ status: 401, description: 'UNAUTHORIZED | TOKEN_EXPIRED | SESSION_REVOKED' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_POLICY (role without manage_users) | ACCOUNT_NOT_APPROVED' })
  @ApiResponse({ status: 429, description: 'RATE_LIMITED: 60 searches per minute per admin (Retry-After header)' })
  @ApiResponse({ status: 503, description: 'SERVICE_UNAVAILABLE (database or Redis unreachable)' })
  search(@Body() body: SearchUsersDto, @CurrentUser() user: AuthUser): Promise<UserSearchResultDto> {
    return this.svc.search({ id: user.id, role: user.role }, body);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'getAdminUser', summary: 'Full user record (audited as user.view_full). Full national ID and mobile only for super_admin / users_admin.' })
  @ApiResponse({ status: 200, type: UserDetailDto })
  @ApiResponse({ status: 401, description: 'UNAUTHORIZED | TOKEN_EXPIRED | SESSION_REVOKED' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_POLICY | ACCOUNT_NOT_APPROVED' })
  @ApiResponse({ status: 404, description: 'USER_NOT_FOUND (malformed id, unknown user, or a staff account seen by a non-super_admin)' })
  @ApiResponse({ status: 429, description: 'RATE_LIMITED: 120 detail views per minute per admin (Retry-After header)' })
  detail(@Param('id') id: string, @CurrentUser() user: AuthUser, @Req() req: AuthedRequest): Promise<UserDetailDto> {
    return this.svc.detail({ id: user.id, role: user.role }, id, req.ip);
  }

  @Post(':id/status')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @ApiOperation({ operationId: 'changeAdminUserStatus', summary: 'Approve, reject, suspend, block or reactivate an account; suspend/block revoke all sessions' })
  @ApiResponse({ status: 200, type: UserDetailDto })
  @ApiResponse({ status: 400, description: 'VALIDATION_FAILED (reason required for rejected | suspended | blocked and for lifting a block; max 500)' })
  @ApiResponse({ status: 401, description: 'UNAUTHORIZED | TOKEN_EXPIRED | SESSION_REVOKED' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_POLICY (also: non-super_admin acting on a staff account)' })
  @ApiResponse({ status: 404, description: 'USER_NOT_FOUND' })
  @ApiResponse({ status: 409, description: 'INVALID_STATUS_TRANSITION | SELF_ACTION_FORBIDDEN' })
  @ApiResponse({ status: 429, description: 'RATE_LIMITED: 30 changes per minute per admin (Retry-After header)' })
  status(@Param('id') id: string, @Body() body: ChangeStatusDto, @CurrentUser() user: AuthUser, @Req() req: AuthedRequest): Promise<UserDetailDto> {
    return this.svc.changeStatus({ id: user.id, role: user.role }, id, body, req.ip);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'updateAdminUser', summary: 'Edit profile fields (names, birth date, gender, province, city, sport). Mobile, national ID and role are not editable.' })
  @ApiResponse({ status: 200, type: UserDetailDto })
  @ApiResponse({ status: 400, description: 'VALIDATION_FAILED (details.fields lists the offending fields)' })
  @ApiResponse({ status: 401, description: 'UNAUTHORIZED | TOKEN_EXPIRED | SESSION_REVOKED' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_POLICY (also: non-super_admin acting on a staff account)' })
  @ApiResponse({ status: 404, description: 'USER_NOT_FOUND' })
  @ApiResponse({ status: 429, description: 'RATE_LIMITED: 30 changes per minute per admin (Retry-After header)' })
  patch(@Param('id') id: string, @Body() body: PatchUserDto, @CurrentUser() user: AuthUser, @Req() req: AuthedRequest): Promise<UserDetailDto> {
    return this.svc.patch({ id: user.id, role: user.role }, id, body, req.ip);
  }
}
