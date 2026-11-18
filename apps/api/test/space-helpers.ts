import { TestApp } from './test-app.js';
import { auth, coachInput, createUser, login, uploadFile, NID, nationalIdFor } from './helpers.js';

/** Registers `mobile` with `input` through the API and has the super admin approve it. */
export async function approvedUser(t: TestApp, admin: string, mobile: string, input: (token: string) => Promise<Record<string, unknown>>) {
  await createUser(t, mobile);
  const token = (await login(t, mobile)).token;
  const sub = await t.http().post('/api/v1/registrations').set(auth(token)).send({ ...(await input(token)), nationalId: nationalIdFor(mobile) }).expect(201);
  await t.http().post(`/api/v1/admin/registrations/${sub.body.id}/approve`).set(auth(admin)).expect(200);
  return { token };
}

export const clubManagerInput = (t: TestApp) => async (token: string) => ({
  role: 'club_manager', firstName: 'رضا', lastName: 'آرین', nationalId: NID[2], termsAccepted: true,
  photoFileId: await uploadFile(t, token, 'photo'), licenseFileId: await uploadFile(t, token, 'document'), provinceId: 'fars', cityId: 'fars-shiraz',
});

export const coachRegistration = (t: TestApp) => (token: string) => coachInput(t, token);

export async function makeClub(t: TestApp, token: string, name = 'باشگاه آرین') {
  await t.http().put('/api/v1/club/profile').set(auth(token)).send({
    name, provinceId: 'fars', cityId: 'fars-shiraz', address: 'شیراز، بلوار چمران', phone: '۰۷۱۳۶۲۰۰۰۰۰', disciplines: ['taekwondo'],
  }).expect(200);
}

export async function spaceBody(t: TestApp, token: string, over: Record<string, unknown> = {}) {
  return {
    name: 'سالن تاتامی A',
    sportId: 'taekwondo',
    description: 'سالن مجهز',
    address: 'شیراز، معالی‌آباد',
    provinceId: 'fars',
    cityId: 'fars-shiraz',
    imageFileIds: [await uploadFile(t, token, 'photo')],
    equipment: ['تاتامی'],
    capacity: 15,
    pricingType: 'hourly',
    basePrice: 300000,
    schedule: [{ day: 0, start: '08:00', end: '12:00' }],
    ...over,
  };
}
