import { applyDecorators, Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AllowUnapproved } from '../auth/decorators/allow-unapproved.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AppError } from '../common/errors';
import { UsersService, type UserView } from '../users/users.service';
import { PanelDashboardDto, PanelHomeDto, ProfileSummaryDto } from './panel.dto';
import { END_USER_ROLES, SECTIONS, isEndUserRole, type EndUserRole } from './panel.sections';

const UNAUTH_NOTE = { status: 401, description: 'UNAUTHORIZED (no token) | TOKEN_EXPIRED | SESSION_REVOKED (revoked session, suspended or blocked account)' } as const;

const homeDocs = (what: string) =>
  applyDecorators(
    ApiResponse({ status: 200, type: PanelHomeDto, description: `${what}: role, profile summary (no national ID, mobile or credentials) and the menu sections` }),
    ApiResponse(UNAUTH_NOTE),
    ApiResponse({ status: 403, description: 'FORBIDDEN_ROLE (any other end-user role or staff) | ACCOUNT_NOT_APPROVED (not approved yet, rejected or unverified)' }),
  );

const limitedDocs = () =>
  applyDecorators(
    ApiResponse({ status: 200, type: PanelDashboardDto, description: 'Profile summary; limited=true while the account is pending_review or rejected' }),
    ApiResponse(UNAUTH_NOTE),
    ApiResponse({ status: 403, description: 'FORBIDDEN_ROLE (staff roles) | ACCOUNT_NOT_APPROVED (unverified)' }),
  );

/** Explicit field list: national ID, mobile and the password hash must never reach a panel response. */
function summary(u: UserView): ProfileSummaryDto {
  return { firstName: u.firstName ?? null, lastName: u.lastName ?? null, status: u.status, memberSince: u.createdAt.toISOString() };
}

@ApiTags('panel')
@Controller()
export class PanelController {
  constructor(private readonly users: UsersService) {}

  private async load(user: AuthUser): Promise<UserView> {
    const u = await this.users.findById(user.id);
    if (!u) throw new AppError('UNAUTHORIZED', 401);
    return u;
  }

  private async home(user: AuthUser, role: EndUserRole): Promise<PanelHomeDto> {
    const u = await this.load(user);
    return { role, profileSummary: summary(u), sections: SECTIONS[role].map((s) => ({ ...s })) };
  }

  @Get('panel/student/home')
  @Roles('student')
  @ApiOperation({ operationId: 'getStudentPanelHome', summary: 'Student panel home (approved students only)' })
  @homeDocs('Student panel home')
  studentHome(@CurrentUser() user: AuthUser): Promise<PanelHomeDto> {
    return this.home(user, 'student');
  }

  @Get('panel/trainer/home')
  @Roles('trainer')
  @ApiOperation({ operationId: 'getTrainerPanelHome', summary: 'Trainer panel home (approved trainers only)' })
  @homeDocs('Trainer panel home')
  trainerHome(@CurrentUser() user: AuthUser): Promise<PanelHomeDto> {
    return this.home(user, 'trainer');
  }

  @Get('panel/club/home')
  @Roles('club_manager')
  @ApiOperation({ operationId: 'getClubPanelHome', summary: 'Club manager panel home (approved club managers only)' })
  @homeDocs('Club manager panel home')
  clubHome(@CurrentUser() user: AuthUser): Promise<PanelHomeDto> {
    return this.home(user, 'club_manager');
  }

  @Get('panel/org/home')
  @Roles('organization')
  @ApiOperation({ operationId: 'getOrgPanelHome', summary: 'Organization panel home (approved organizations only)' })
  @homeDocs('Organization panel home')
  orgHome(@CurrentUser() user: AuthUser): Promise<PanelHomeDto> {
    return this.home(user, 'organization');
  }

  @Get('panel/referee/home')
  @Roles('referee')
  @ApiOperation({ operationId: 'getRefereePanelHome', summary: 'Referee panel home (approved referees only)' })
  @homeDocs('Referee panel home')
  refereeHome(@CurrentUser() user: AuthUser): Promise<PanelHomeDto> {
    return this.home(user, 'referee');
  }

  @Get('panel/dashboard')
  @Roles(...END_USER_ROLES)
  @AllowUnapproved('pending_review', 'rejected')
  @ApiOperation({ operationId: 'getPanelDashboard', summary: 'Dashboard for any end-user role; limited while the account is pending_review or rejected' })
  @limitedDocs()
  dashboard(@CurrentUser() user: AuthUser): Promise<PanelDashboardDto> {
    return this.limitedView(user);
  }

  @Get('profile')
  @Roles(...END_USER_ROLES)
  @AllowUnapproved('pending_review', 'rejected')
  @ApiOperation({ operationId: 'getProfile', summary: 'Own profile summary for any end-user role; limited while the account is pending_review or rejected' })
  @limitedDocs()
  profile(@CurrentUser() user: AuthUser): Promise<PanelDashboardDto> {
    return this.limitedView(user);
  }

  private async limitedView(user: AuthUser): Promise<PanelDashboardDto> {
    if (!isEndUserRole(user.role)) throw new AppError('FORBIDDEN_ROLE', 403);
    const u = await this.load(user);
    return { role: u.role, profileSummary: summary(u), limited: u.status !== 'approved' };
  }
}
