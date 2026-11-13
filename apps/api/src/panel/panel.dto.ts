import { ApiProperty } from '@nestjs/swagger';
import { ACCOUNT_STATUSES } from '../users/account-status';

export class ProfileSummaryDto {
  @ApiProperty({ nullable: true, type: String }) firstName!: string | null;
  @ApiProperty({ nullable: true, type: String }) lastName!: string | null;
  @ApiProperty({ enum: ACCOUNT_STATUSES }) status!: string;
  @ApiProperty({ description: 'ISO 8601 registration time' }) memberSince!: string;
}

export class PanelSectionDto {
  @ApiProperty() key!: string;
  @ApiProperty() label!: string;
}

export class PanelHomeDto {
  @ApiProperty() role!: string;
  @ApiProperty({ type: ProfileSummaryDto }) profileSummary!: ProfileSummaryDto;
  @ApiProperty({ type: [PanelSectionDto] }) sections!: PanelSectionDto[];
}

export class PanelDashboardDto {
  @ApiProperty() role!: string;
  @ApiProperty({ type: ProfileSummaryDto }) profileSummary!: ProfileSummaryDto;
  @ApiProperty({ description: 'true while the account is not approved (pending_review or rejected): reduced view' }) limited!: boolean;
}
