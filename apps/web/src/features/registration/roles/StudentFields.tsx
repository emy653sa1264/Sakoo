import { RoleFieldSet, type RoleFieldsProps, type RoleSpec } from './shared';

export const studentSpec: RoleSpec = { fields: [{ name: 'clubName', label: 'نام باشگاه', kind: 'text', required: false }] };
export const StudentFields = (p: RoleFieldsProps) => <RoleFieldSet spec={studentSpec} {...p} />;
