import { RoleFieldSet, type RoleFieldsProps, type RoleSpec } from './shared';

export const organizationSpec: RoleSpec = {
  fields: [
    { name: 'legalName', label: 'نام حقوقی', kind: 'text', required: true },
    { name: 'nationalEntityId', label: 'شناسهٔ ملی', kind: 'entityId', required: true, hint: '۱۱ رقم' },
    { name: 'registrationNumber', label: 'شمارهٔ ثبت', kind: 'text', required: true },
    { name: 'representativeName', label: 'نام نماینده', kind: 'text', required: true },
    { name: 'representativeTitle', label: 'سمت نماینده', kind: 'text', required: true },
  ],
};
export const OrganizationFields = (p: RoleFieldsProps) => <RoleFieldSet spec={organizationSpec} {...p} />;
