import { RoleFieldSet, type RoleFieldsProps, type RoleSpec } from './shared';

export const trainerSpec: RoleSpec = {
  fields: [
    { name: 'level', label: 'سطح حکم', kind: 'text', required: true },
    { name: 'yearsOfExperience', label: 'سابقهٔ مربیگری (سال)', kind: 'integer', required: true },
    { name: 'clubName', label: 'باشگاه', kind: 'text', required: false },
  ],
};
export const TrainerFields = (p: RoleFieldsProps) => <RoleFieldSet spec={trainerSpec} {...p} />;
