/**
 * Club seed (idempotent): board 07 data — the 180 club, سارا محمدی's certificate SK-180-0427,
 * a submission waiting for review, a club manager's gym in Shiraz and a legal entity for Fars.
 */
import type { INestApplicationContext } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { RoleApplicationInput } from '@seko/shared';
import { UsersService } from '../users/users.service.js';
import { User, UserDocument } from '../users/user.schema.js';
import { FilesService } from '../files/files.service.js';
import { RegistrationsService } from '../registrations/registrations.service.js';
import { AdminRegistrationsService } from '../registrations/admin-registrations.service.js';
import { ProClubsService } from '../pro-clubs/pro-clubs.service.js';
import { MembershipsService } from '../pro-clubs/memberships.service.js';
import { CertificatesService } from '../pro-clubs/certificates.service.js';
import { ProClub, ProClubDocument } from '../pro-clubs/pro-club.schema.js';
import { Counter } from '../pro-clubs/certificate.schema.js';
import { CertificateTemplatesService } from '../pro-clubs/certificate-templates.service.js';
import { SportClubsService } from '../sport-clubs/sport-clubs.service.js';
import { MockZibalGateway, PAYMENT_GATEWAY } from '../payments/gateway.js';

const PASSWORD = 'Seko@1234';
const COACH_CODE = '4218';

const jpeg = () =>
  Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]),
    Buffer.alloc(512),
    Buffer.from([0xff, 0xd9]),
  ]);
const pdf = () => Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
function mp4(): Buffer {
  const head = Buffer.alloc(32);
  head.writeUInt32BE(32, 0);
  head.write('ftyp', 4);
  head.write('isom', 8);
  head.write('isom', 16);
  return Buffer.concat([head, Buffer.alloc(4096)]);
}
/** Checksum-valid national id from a 9-digit body. */
function nationalId(body: number): string {
  const d = String(body).padStart(9, '0').split('').map(Number);
  const s = d.reduce((acc, n, i) => acc + n * (10 - i), 0) % 11;
  return d.join('') + String(s < 2 ? s : 11 - s);
}

export const CLUB_180_SEED = {
  slug: '180',
  title: 'کلوب ۱۸۰ درجه‌ای‌ها',
  englishTitle: '180 Degree Club',
  description: 'اسپلیت کامل ۱۸۰ درجه را با ویدیوی استاندارد ثبت کنید. داوران سکو زاویه، پایداری و اجرای بدون کمک را بررسی می‌کنند.',
  fee: 490000,
  certificatePrefix: 'SK-180',
  level: 'اسپلیت کامل ۱۸۰ درجه',
  requirements: [
    'اجرای اسپلیت جلو یا پهلو با زاویهٔ کامل ۱۸۰ درجه',
    'حفظ حالت حداقل ۵ ثانیه بدون کمک دست',
    'عضویت فعال در کلوب و پرداخت حق عضویت',
  ],
  videoStandards: [
    'دوربین ثابت، در ارتفاع لگن و از روبه‌رو',
    'MP4 یا MOV، حداقل ۷۲۰p، بین ۱۵ تا ۶۰ ثانیه',
    'تمام بدن در کادر، بدون برش و ویرایش',
  ],
  reviewDays: 7,
  published: true,
};

/** Example for the certificate templates: a juggling («روپایی») club whose certificate shows two measured indicators. */
export const CLUB_RUPAYI_SEED = {
  slug: 'rupayi',
  title: 'کلوب روپایی',
  englishTitle: 'Juggling Club',
  description: 'تعداد روپایی پیاپی خود را با ویدیوی استاندارد ثبت کنید؛ داوران سکو شمارش را بازبینی می‌کنند.',
  fee: 290000,
  certificatePrefix: 'SK-RP',
  level: 'روپایی پیاپی',
  requirements: ['اجرای روپایی پیاپی بدون افتادن توپ'],
  videoStandards: ['دوربین ثابت و تمام بدن در کادر', 'MP4 یا MOV، حداقل ۷۲۰p، بین ۱۵ تا ۶۰ ثانیه'],
  reviewDays: 7,
  published: true,
};
export const RUPAYI_TEMPLATE_SEED = {
  disciplineId: 'taekwondo',
  preset: 'modern' as const,
  primaryColor: '#0F5132',
  accentColor: '#F59E0B',
  logoFileId: null,
  heading: 'گواهی رسمی روپایی',
  bodyText: '',
  indicators: [
    { key: 'juggles', label: 'تعداد روپایی موفق', type: 'number' as const, unit: 'بار', order: 0 },
    { key: 'camera_angle', label: 'زاویهٔ دوربین', type: 'angle' as const, unit: 'درجه', order: 1 },
  ],
};

export async function seedClubs(app: INestApplicationContext, superAdmin: UserDocument): Promise<string> {
  const users = app.get(UsersService);
  const files = app.get(FilesService);
  const registrations = app.get(RegistrationsService);
  const admin = app.get(AdminRegistrationsService);
  const proClubs = app.get(ProClubsService);
  const memberships = app.get(MembershipsService);
  const certificates = app.get(CertificatesService);
  const sportClubs = app.get(SportClubsService);
  const userModel = app.get<Model<User>>(getModelToken(User.name));
  const clubModel = app.get<Model<ProClub>>(getModelToken(ProClub.name));
  const counterModel = app.get<Model<Counter>>(getModelToken(Counter.name));

  /** Returns the user for `mobile`, registering and approving it with `input` when missing. */
  async function persona(mobile: string, input: (f: { photo: string; doc: string }) => RoleApplicationInput, coachCode?: string) {
    const existing = await users.findByMobile(mobile);
    if (existing) return existing;
    const user = await users.create({ mobile, password: PASSWORD });
    const photo = (await files.upload(user, 'photo', jpeg(), 'photo-3x4.jpg')).id;
    const doc = (await files.upload(user, 'document', pdf(), 'document.pdf')).id;
    const application = await registrations.submit(user, input({ photo, doc }));
    await admin.approve(application.id, superAdmin);
    if (coachCode) await userModel.updateOne({ _id: user._id, 'roles.role': 'coach' }, { $set: { 'roles.$.coachCode': coachCode } });
    return (await users.findById(user._id))!;
  }
  const base = (firstName: string, lastName: string, n: number) => ({ firstName, lastName, nationalId: nationalId(n), termsAccepted: true as const });

  // Same personas as seed.ts (no-ops when it already ran).
  const coach = await persona('09120000001', (f) => ({
    role: 'coach', ...base('علی', 'رضایی', 228019476), photoFileId: f.photo, certificateFileId: f.doc,
    disciplines: ['taekwondo', 'wushu'], provinceId: 'fars', cityId: 'fars-shiraz',
  }), COACH_CODE);
  const sara = await persona('09120000011', (f) => ({ role: 'student', ...base('سارا', 'محمدی', 310000100), birthDate: `${new Date().getFullYear() - 11}-01-15`, guardianMobile: '09120000016', guardianConsent: true, photoFileId: f.photo, coachCode: COACH_CODE }));
  const amir = await persona('09120000012', (f) => ({ role: 'student', ...base('امیرعلی', 'کاظمی', 310000101), birthDate: `${new Date().getFullYear() - 21}-01-15`, photoFileId: f.photo, coachCode: COACH_CODE }));
  const manager = await persona('09120000026', (f) => ({
    role: 'club_manager', ...base('حمید', 'آرین', 410000900), photoFileId: f.photo, licenseFileId: f.doc,
    provinceId: 'fars', cityId: 'fars-shiraz',
  }));
  await persona('09120000027', (f) => ({
    role: 'legal_entity', ...base('مریم', 'شریفی', 410000800), photoFileId: f.photo, organizationName: 'هیئت تکواندو استان فارس',
    position: 'رئیس هیئت', appointmentFileId: f.doc, provinceId: 'fars', cityId: 'fars-shiraz',
  }));

  // Professional club.
  const club: ProClubDocument = (await clubModel.findOne({ slug: CLUB_180_SEED.slug }).exec()) ?? (await proClubs.create(CLUB_180_SEED));

  // Example template: «روپایی» (successful juggles count + camera angle). No football discipline exists yet, so it is bound to taekwondo.
  const rupayi: ProClubDocument = (await clubModel.findOne({ slug: CLUB_RUPAYI_SEED.slug }).exec()) ?? (await proClubs.create(CLUB_RUPAYI_SEED));
  const templates = app.get(CertificateTemplatesService);
  if (!(await templates.forClubDiscipline(rupayi._id, RUPAYI_TEMPLATE_SEED.disciplineId))) {
    await templates.create({ clubId: rupayi.id as string, ...RUPAYI_TEMPLATE_SEED }, superAdmin);
  }

  // سارا: certificate SK-180-0427 (as on board 07).
  if (!(await memberships.findMine(sara, club))) {
    await counterModel.updateOne({ key: `certificate:${club.certificatePrefix}`, seq: { $lt: 426 } }, { $set: { seq: 426 } }, { upsert: true }).catch(() => undefined);
    const m = await submitted(sara, 'taekwondo');
    await memberships.review(m.id, superAdmin, { decision: 'approve', scores: { angle: 10, stability: 9, unassisted: 10 }, feedback: 'اجرای کامل و پایدار' });
    await certificates.issue(m.id, superAdmin);
  }
  // امیرعلی: video under review (the admin queue).
  if (!(await memberships.findMine(amir, club))) await submitted(amir, 'wushu');

  async function submitted(user: UserDocument, disciplineId: string) {
    // Sara is a child: her demo payment is taken as already approved (this document is never saved).
    user.birthDate = '1990-01-01';
    await memberships.join(user, club, { disciplineId });
    const { trackId } = await memberships.startPayment(user, club);
    // Dev data: the payer completes the mock Zibal page, then the club fee is verified through PaymentsService.
    await app.get<MockZibalGateway>(PAYMENT_GATEWAY).complete(trackId!, true);
    await memberships.verifyPayment(user, club, trackId!);
    const video = await files.upload(user, 'video', mp4(), 'split-180.mp4');
    return memberships.submitVideo(user, club, video.id);
  }

  // Club manager's gym in Shiraz with coach 4218.
  try {
    await sportClubs.profile(manager);
  } catch {
    await sportClubs.upsertProfile(manager, {
      name: 'باشگاه آرین شیراز',
      provinceId: 'fars',
      cityId: 'fars-shiraz',
      address: 'شیراز، بلوار چمران',
      phone: '07136200000',
      disciplines: ['taekwondo', 'wushu'],
      description: 'باشگاه تخصصی رشته‌های رزمی',
    });
    await sportClubs.addCoach(manager, COACH_CODE).catch(() => undefined);
    // Dev data: the seeded coach consents to the invitation right away.
    const club = await sportClubs.profile(manager);
    await sportClubs.answerInvite(coach, club.id, true).catch(() => undefined);
  }

  return 'clubs: 180 club, SK-180-0427, روپایی club + certificate template, 1 under review, club manager + legal entity (fars)';
}
