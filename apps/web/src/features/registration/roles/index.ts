import type { Role } from '../model';
import { ClubManagerFields, clubManagerSpec } from './ClubManagerFields';
import { OrganizationFields, organizationSpec } from './OrganizationFields';
import { RefereeFields, refereeSpec } from './RefereeFields';
import type { RoleFieldsProps, RoleSpec } from './shared';
import { StudentFields, studentSpec } from './StudentFields';
import { TrainerFields, trainerSpec } from './TrainerFields';

export const ROLE_SPECS: Record<Role, RoleSpec> = {
  student: studentSpec,
  trainer: trainerSpec,
  club_manager: clubManagerSpec,
  organization: organizationSpec,
  referee: refereeSpec,
};
export const ROLE_COMPONENTS: Record<Role, (p: RoleFieldsProps) => React.JSX.Element> = {
  student: StudentFields,
  trainer: TrainerFields,
  club_manager: ClubManagerFields,
  organization: OrganizationFields,
  referee: RefereeFields,
};
