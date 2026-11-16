export const Role = {
  Coach: 'coach',
  Student: 'student',
  ClubManager: 'club_manager',
  Parent: 'parent',
  LegalEntity: 'legal_entity',
  /** Store owner selling in the SEKO marketplace. */
  Seller: 'seller',
  SuperAdmin: 'super_admin',
} as const;
export type Role = (typeof Role)[keyof typeof Role];
export const ApplicantRoles = ['coach', 'student', 'club_manager', 'parent', 'legal_entity', 'seller'] as const;
export type ApplicantRole = (typeof ApplicantRoles)[number];

export const RegistrationStatus = {
  Pending: 'pending',
  Approved: 'approved',
  Rejected: 'rejected',
  CorrectionRequired: 'correction_required',
} as const;
export type RegistrationStatus = (typeof RegistrationStatus)[keyof typeof RegistrationStatus];

/** Professional club membership statuses (Jp.txt club_statuses). */
export const ClubStatus = {
  NotRegistered: 'not_registered',
  Registered: 'registered',
  PaymentPending: 'payment_pending',
  PaymentCompleted: 'payment_completed',
  VideoPending: 'video_pending',
  UnderReview: 'under_review',
  CorrectionRequired: 'correction_required',
  Approved: 'approved',
  Rejected: 'rejected',
  CertificateIssued: 'certificate_issued',
} as const;
export type ClubStatus = (typeof ClubStatus)[keyof typeof ClubStatus];

export const RoleLabels: Record<Role, string> = {
  coach: 'مربی',
  student: 'هنرجو',
  club_manager: 'مدیر باشگاه',
  parent: 'والدین',
  legal_entity: 'اشخاص حقوقی',
  seller: 'فروشنده',
  super_admin: 'مدیر کل',
};
