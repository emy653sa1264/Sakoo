import { RoleFieldSet, type RoleFieldsProps, type RoleSpec } from './shared';

export const refereeSpec: RoleSpec = {
  fields: [
    { name: 'level', label: 'سطح داوری', kind: 'text', required: true },
    { name: 'yearsOfExperience', label: 'سابقهٔ داوری (سال)', kind: 'integer', required: true },
    { name: 'refereeCertificateNumber', label: 'شمارهٔ حکم داوری', kind: 'text', required: true },
  ],
};
export const RefereeFields = (p: RoleFieldsProps) => <RoleFieldSet spec={refereeSpec} {...p} />;
