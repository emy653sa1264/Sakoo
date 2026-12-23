/**
 * Development seed (idempotent): personas from the design boards.
 * Run: pnpm --filter api seed   (all passwords: Seko@1234 — dev only)
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { RoleApplicationInput } from '@seko/shared';
import { AppModule } from '../app.module.js';
import { UsersService } from '../users/users.service.js';
import { User, UserDocument } from '../users/user.schema.js';
import { FilesService } from '../files/files.service.js';
import { RegistrationsService } from '../registrations/registrations.service.js';
import { AdminRegistrationsService } from '../registrations/admin-registrations.service.js';
import { Application } from '../registrations/application.schema.js';
import { env } from '../config/env.js';
import { seedTraining } from './training.seed.js';
import { seedClubs } from './clubs.seed.js';
import { seedCommerce } from './seed-commerce.js';

try {
  process.loadEnvFile();
} catch {
  /* no .env: rely on the environment */
}

const PASSWORD = 'Seko@1234';

/** Builds a checksum-valid national id from a 9-digit body. */
function nationalId(body: number): string {
  const d = String(body).padStart(9, '0').split('').map(Number);
  const s = d.reduce((acc, n, i) => acc + n * (10 - i), 0) % 11;
  return d.join('') + String(s < 2 ? s : 11 - s);
}

function jpeg(): Buffer {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]),
    Buffer.alloc(512),
    Buffer.from([0xff, 0xd9]),
  ]);
}
function pdf(): Buffer {
  return Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n');
}

type Persona = {
  mobile: string;
  input: (files: { photo: string; doc: string }) => RoleApplicationInput;
  decide?: 'approve';
  coachCode?: string;
};

const base = (firstName: string, lastName: string, n: number) => ({
  firstName,
  lastName,
  nationalId: nationalId(n),
  termsAccepted: true as const,
});

/** A birth date `years` years ago. */
const bornYearsAgo = (years: number) => `${new Date().getFullYear() - years}-01-15`;
/** What a student under 18 also gives. */
const guardian = { guardianMobile: '09120000016', guardianConsent: true };

const personas: Persona[] = [
  {
    mobile: '09120000001',
    decide: 'approve',
    coachCode: '4218',
    input: (f) => ({
      role: 'coach', ...base('علی', 'رضایی', 228019476), photoFileId: f.photo, certificateFileId: f.doc,
      disciplines: ['taekwondo', 'wushu'], provinceId: 'fars', cityId: 'fars-shiraz',
    }),
  },
  ...[
    // Sara is a child with a linked parent, Niayesh a teenager without one, the others are adults.
    ['سارا', 'محمدی', '09120000011', 11] as const,
    ['امیرعلی', 'کاظمی', '09120000012', 21] as const,
    ['محمد', 'صادقی', '09120000013', 24] as const,
    ['نیایش', 'احمدی', '09120000014', 15] as const,
    ['پارسا', 'نوری', '09120000015', 33] as const,
  ].map(([fn, ln, mobile, age], i): Persona => ({
    mobile,
    decide: 'approve',
    input: (f) => ({ role: 'student', ...base(fn, ln, 310000100 + i), birthDate: bornYearsAgo(age), ...(age < 18 ? guardian : {}), photoFileId: f.photo, coachCode: '4218' }),
  })),
  {
    // Second approved coach: Sara also trains with her (a student with two coaches), and she invited Amirali.
    mobile: '09120000002',
    decide: 'approve',
    coachCode: '7356',
    input: (f) => ({
      role: 'coach', ...base('مریم', 'کاظمی', 410001000), photoFileId: f.photo, certificateFileId: f.doc,
      disciplines: ['karate'], provinceId: 'fars', cityId: 'fars-shiraz',
    }),
  },
  {
    mobile: '09120000021',
    input: (f) => ({
      role: 'club_manager', ...base('باشگاه', 'آرین', 410000200), photoFileId: f.photo, licenseFileId: f.doc,
      provinceId: 'isfahan', cityId: 'isfahan-isfahan',
    }),
  },
  {
    mobile: '09120000022',
    input: (f) => ({
      role: 'legal_entity', ...base('هیئت ووشو', 'استان', 410000300), photoFileId: f.photo, organizationName: 'هیئت ووشو استان تهران',
      position: 'رئیس هیئت', appointmentFileId: f.doc, provinceId: 'tehran', cityId: 'tehran-tehran',
    }),
  },
  {
    mobile: '09120000023',
    input: (f) => ({
      role: 'coach', ...base('نرگس', 'توکلی', 410000400), photoFileId: f.photo, certificateFileId: f.doc,
      disciplines: ['karate'], provinceId: 'khorasan-razavi', cityId: 'khorasan-razavi-mashhad',
    }),
  },
  {
    mobile: '09120000024',
    input: () => ({
      role: 'parent', ...base('مهدی', 'کریمی', 410000500), relation: 'father', studentName: 'آرش کریمی',
      disciplineId: 'taekwondo', provinceId: 'fars', cityId: 'fars-shiraz',
    }),
  },
  {
    // Sara's father (approved; linked to her by the training seed).
    mobile: '09120000016',
    decide: 'approve',
    input: () => ({
      role: 'parent', ...base('رضا', 'محمدی', 410000700), relation: 'father', studentName: 'سارا محمدی',
      disciplineId: 'taekwondo', provinceId: 'fars', cityId: 'fars-shiraz',
    }),
  },
  {
    // Approved seller: store «ورزش‌سرای پارس» with three products (seed-commerce).
    mobile: '09120000028',
    decide: 'approve',
    input: (f) => ({
      role: 'seller', ...base('حسین', 'پارسا', 410001100), photoFileId: f.photo, storeName: 'ورزش‌سرای پارس',
      storeDescription: 'لوازم ورزش‌های رزمی با ارسال از شیراز.', provinceId: 'fars', cityId: 'fars-shiraz',
    }),
  },
  {
    mobile: '09120000025',
    input: (f) => ({ role: 'student', ...base('کیان', 'مرادی', 410000600), birthDate: bornYearsAgo(19), photoFileId: f.photo, coachCode: '4218' }),
  },
];

async function main() {
  // Demo data pays club fees on the mock gateway page and must never touch a real gateway or send real SMS.
  if (env().PAYMENT_DRIVER !== 'mock' || env().SMS_DRIVER !== 'mock') {
    throw new Error('The demo seed needs PAYMENT_DRIVER=mock and SMS_DRIVER=mock.');
  }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const users = app.get(UsersService);
  const files = app.get(FilesService);
  const registrations = app.get(RegistrationsService);
  const admin = app.get(AdminRegistrationsService);
  const userModel = app.get<Model<User>>(getModelToken(User.name));
  const appModel = app.get<Model<Application>>(getModelToken(Application.name));
  const superAdmin = (await users.findByMobile(env().SUPER_ADMIN_MOBILE)) as UserDocument;

  // Backfill the `open` flag for applications created before it existed.
  await appModel.updateMany({ open: { $exists: false }, status: { $in: ['pending', 'correction_required'] } }, { $set: { open: true } });
  await appModel.updateMany({ open: { $exists: false } }, { $set: { open: false } });

  let created = 0;
  for (const p of personas) {
    if (await users.findByMobile(p.mobile)) continue;
    const user = await users.create({ mobile: p.mobile, password: PASSWORD });
    const photo = (await files.upload(user, 'photo', jpeg(), 'photo-3x4.jpg')).id;
    const doc = (await files.upload(user, 'document', pdf(), 'document.pdf')).id;
    const application = await registrations.submit(user, p.input({ photo, doc }));
    if (p.decide === 'approve') {
      await admin.approve(application.id, superAdmin);
      if (p.coachCode) {
        await userModel.updateOne({ _id: user._id, 'roles.role': 'coach' }, { $set: { 'roles.$.coachCode': p.coachCode } });
      }
    }
    created++;
  }
  // Spread pending submissions over the last few days so "waiting time" looks like board 06.
  const hoursAgo = [52, 31, 26, 19, 12, 8];
  const pending = await appModel.find({ status: 'pending' }).sort({ submittedAt: 1 });
  await Promise.all(
    pending.map((a, i) => appModel.updateOne({ _id: a._id }, { submittedAt: new Date(Date.now() - (hoursAgo[i] ?? 1) * 3_600_000) })),
  );

  console.log(`seed: ${created} personas created, ${pending.length} pending applications`);
  console.log(await seedTraining(app, { coachMobile: '09120000001', parentMobile: '09120000016', secondCoachMobile: '09120000002' }));
  console.log(await seedClubs(app, superAdmin));
  await seedCommerce(app);
  console.log('seed: wallet, shop and blog data ready');
  await app.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
