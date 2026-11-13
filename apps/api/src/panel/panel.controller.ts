import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequireApproved } from '../auth/decorators/require-approved.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AppError } from '../common/errors';
import { UsersService, type UserView } from '../users/users.service';
import { PanelDashboardDto, PanelHomeDto, ProfileSummaryDto } from './panel.dto';
import { END_USER_ROLES, SECTIONS, isEndUserRole, type EndUserRole } from './panel.sections';

const FORBIDDEN_NOTE = { status: 403, description: 'FORBIDDEN_ROLE (other roles and staff) | ACCOUNT_NOT_APPROVED (pending_review, rejected)' } as const;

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
  @RequireApproved()
  @ApiOperation({ operationId: 'getStudentPanelHome', summary: 'Student panel home (approved students only)' })
  @ApiResponse({ status: 200, type: PanelHomeDto })
  @ApiResponse(FORBIDDEN_NOTE)
  studentHome(@CurrentUser() user: AuthUser): Promise<PanelHomeDto> {
    return this.home(user, 'student');
  }

  @Get('panel/trainer/home')
  @Roles('trainer')
  @RequireApproved()
  @ApiOperation({ operationId: 'getTrainerPanelHome', summary: 'Trainer panel home (approved trainers only)' })
  @ApiResponse({ status: 200, type: PanelHomeDto })
  @ApiResponse(FORBIDDEN_NOTE)
  trainerHome(@CurrentUser() user: AuthUser): Promise<PanelHomeDto> {
    return this.home(user, 'trainer');
  }

  @Get('panel/club/home')
  @Roles('club_manager')
  @RequireApproved()
  @ApiOperation({ operationId: 'getClubPanelHome', summary: 'Club manager panel home (approved club managers only)' })
  @ApiResponse({ status: 200, type: PanelHomeDto })
  @ApiResponse(FORBIDDEN_NOTE)
  clubHome(@CurrentUser() user: AuthUser): Promise<PanelHomeDto> {
    return this.home(user, 'club_manager');
  }

  @Get('panel/org/home')
  @Roles('organization')
  @RequireApproved()
  @ApiOperation({ operationId: 'getOrgPanelHome', summary: 'Organization panel home (approved organizations only)' })
  @ApiResponse({ status: 200, type: PanelHomeDto })
  @ApiResponse(FORBIDDEN_NOTE)
  orgHome(@CurrentUser() user: AuthUser): Promise<PanelHomeDto> {
    return this.home(user, 'organization');
  }

  @Get('panel/referee/home')
  @Roles('referee')
  @RequireApproved()
  @ApiOperation({ operationId: 'getRefereePanelHome', summary: 'Referee panel home (approved referees only)' })
  @ApiResponse({ status: 200, type: PanelHomeDto })
  @ApiResponse(FORBIDDEN_NOTE)
  refereeHome(@CurrentUser() user: AuthUser): Promise<PanelHomeDto> {
    return this.home(user, 'referee');
  }

  @Get('panel/dashboard')
  @Roles(...END_USER_ROLES)
  @ApiOperation({ operationId: 'getPanelDashboard', summary: 'Dashboard for any end-user role; limited while the account is pending_review or rejected' })
  @ApiResponse({ status: 200, type: PanelDashboardDto })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_ROLE (staff roles)' })
  dashboard(@CurrentUser() user: AuthUser): Promise<PanelDashboardDto> {
    return this.limitedView(user);
  }

  @Get('profile')
  @Roles(...END_USER_ROLES)
  @ApiOperation({ operationId: 'getProfile', summary: 'Own profile summary for any end-user role; limited while the account is pending_review or rejected' })
  @ApiResponse({ status: 200, type: PanelDashboardDto })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_ROLE (staff roles)' })
  profile(@CurrentUser() user: AuthUser): Promise<PanelDashboardDto> {
    return this.limitedView(user);
  }

  private async limitedView(user: AuthUser): Promise<PanelDashboardDto> {
    if (!isEndUserRole(user.role)) throw new AppError('FORBIDDEN_ROLE', 403);
    // Only pending_review, approved and rejected accounts get this reduced view; unverified accounts have not finished registration.
    if (user.status === 'unverified') throw new AppError('ACCOUNT_NOT_APPROVED', 403);
    const u = await this.load(user);
    return { role: u.role, profileSummary: summary(u), limited: u.status !== 'approved' };
  }
}
