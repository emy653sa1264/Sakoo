import { fromJalali } from '@sakko/web-common';
import { MSG } from '../model';
import { RoleFieldSet, type RoleFieldsProps, type RoleSpec } from './shared';

export const clubManagerSpec: RoleSpec = {
  fields: [
    { name: 'clubName', label: 'نام باشگاه', kind: 'text', required: true },
    { name: 'licenseNumber', label: 'شمارهٔ پروانه', kind: 'text', required: true },
    { name: 'licenseIssuedAt', label: 'تاریخ صدور پروانه (شمسی)', kind: 'jalali', required: true },
    { name: 'licenseExpiresAt', label: 'تاریخ انقضای پروانه (شمسی)', kind: 'jalali', required: true },
  ],
  cross(v, today) {
    const issued = fromJalali(v.licenseIssuedAt ?? '');
    const expires = fromJalali(v.licenseExpiresAt ?? '');
    if (!issued || !expires) return {};
    if (issued > today) return { licenseIssuedAt: MSG.future };
    if (expires <= today) return { licenseExpiresAt: MSG.mustBeFuture };
    if (expires <= issued) return { licenseExpiresAt: MSG.endBeforeStart };
    return {};
  },
};
export const ClubManagerFields = (p: RoleFieldsProps) => <RoleFieldSet spec={clubManagerSpec} {...p} />;
