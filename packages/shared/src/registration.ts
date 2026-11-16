import { z } from 'zod';
import { nationalIdSchema, digitsSchema, mobileSchema } from './validators';
import { normalizePersianText } from './normalize';

const persianText = (max = 80) => z.string().transform(normalizePersianText).pipe(z.string().min(2).max(max));
const id = z.string().min(1);

const common = {
  firstName: persianText(),
  lastName: persianText(),
  nationalId: nationalIdSchema,
  termsAccepted: z.literal(true, { message: 'پذیرش قوانین الزامی است.' }),
  nationalCardFileId: id.optional(),
};
const location = { provinceId: id, cityId: id };

export const CoachApplication = z.object({
  role: z.literal('coach'),
  ...common,
  ...location,
  photoFileId: id,
  certificateFileId: id,
  disciplines: z.array(id).min(1).max(3),
});
export const StudentApplication = z.object({
  role: z.literal('student'),
  ...common,
  photoFileId: id,
  coachCode: digitsSchema(4),
});
export const ClubManagerApplication = z.object({
  role: z.literal('club_manager'),
  ...common,
  ...location,
  photoFileId: id,
  licenseFileId: id,
});
export const ParentApplication = z.object({
  role: z.literal('parent'),
  ...common,
  ...location,
  relation: z.enum(['father', 'mother']),
  studentName: persianText(),
  disciplineId: id,
});
export const LegalEntityApplication = z.object({
  role: z.literal('legal_entity'),
  ...common,
  ...location,
  photoFileId: id,
  organizationName: persianText(120),
  position: persianText(),
  appointmentFileId: id,
});

/** Store owner: the photo is the store's logo; the business licence (جواز کسب) is optional. */
export const SellerApplication = z.object({
  role: z.literal('seller'),
  ...common,
  ...location,
  photoFileId: id,
  storeName: z.string().transform(normalizePersianText).pipe(z.string().min(2).max(60)),
  storeDescription: z.string().transform(normalizePersianText).pipe(z.string().max(1000)).optional(),
  businessLicenseFileId: id.optional(),
});

export const RoleApplicationInput = z.discriminatedUnion('role', [
  CoachApplication,
  StudentApplication,
  ClubManagerApplication,
  ParentApplication,
  LegalEntityApplication,
  SellerApplication,
]);
export type RoleApplicationInput = z.infer<typeof RoleApplicationInput>;

/** Document/section keys an admin can mark ok/rejected. */
export const ApplicationItemKeys = ['personal', 'photo', 'certificate', 'license', 'appointment', 'nationalCard', 'businessLicense'] as const;
export type ApplicationItemKey = (typeof ApplicationItemKeys)[number];

/** Maps item key → data field holding its file id. */
export const ItemFileField: Partial<Record<ApplicationItemKey, string>> = {
  photo: 'photoFileId',
  certificate: 'certificateFileId',
  license: 'licenseFileId',
  appointment: 'appointmentFileId',
  nationalCard: 'nationalCardFileId',
  businessLicense: 'businessLicenseFileId',
};

/** A coach registers one of their own students (POST /coach/students): approved at once, linked to that coach. */
export const CoachAddStudentInput = z.object({
  firstName: persianText(),
  lastName: persianText(),
  mobile: mobileSchema,
  nationalId: nationalIdSchema,
});
export type CoachAddStudentInput = z.infer<typeof CoachAddStudentInput>;
