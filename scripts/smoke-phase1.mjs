#!/usr/bin/env node
/* Phase 1 end-to-end smoke (Node 20+, no dependencies). Needs infra + the API running in development with SMS_PROVIDER=fake
 * (so GET /api/dev/last-sms exists). Seeds a smoke admin, registers a trainer over HTTP, uploads three fixtures through the
 * presigned flow, submits, approves the documents as admin (cookie mode) and checks the panel guards.
 * Env: SMOKE_API (default http://localhost:3000), SMOKE_SKIP_SEED=1 to skip the admin seed, SMOKE_ADMIN_NATIONAL_ID /
 * SMOKE_ADMIN_MOBILE / SMOKE_ADMIN_PASSWORD to override the smoke admin. Creates real rows (a new trainer per run) in the dev DB. */
import { spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';

const API = (process.env.SMOKE_API ?? 'http://localhost:3000').replace(/\/$/, '');

function nationalId(n) {
  const body = String(100000000 + n).slice(-9);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(body[i]) * (10 - i);
  const r = sum % 11;
  return body + String(r < 2 ? r : 11 - r);
}

const ADMIN = {
  nationalId: process.env.SMOKE_ADMIN_NATIONAL_ID ?? nationalId(990001),
  mobile: process.env.SMOKE_ADMIN_MOBILE ?? '09190000099',
  password: process.env.SMOKE_ADMIN_PASSWORD ?? 'SmokeAdmin2026x',
};
const TRAINER_PASSWORD = 'SmokeTrainer2026x';

let failed = 0;
let total = 0;
async function step(name, fn) {
  total += 1;
  try {
    const detail = await fn();
    console.log(`PASS  ${name}${detail ? ` (${detail})` : ''}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL  ${name}: ${e instanceof Error ? e.message : e}`);
  }
}
function expectStatus(res, want, what) {
  if (res.status !== want) throw new Error(`${what}: expected HTTP ${want}, got ${res.status} ${res.text.slice(0, 200)}`);
}
async function call(method, path, { body, token, headers = {}, cookies } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (token) h.authorization = `Bearer ${token}`;
  if (cookies) h.cookie = cookies;
  const res = await fetch(`${API}/api${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, json, text, setCookie: res.headers.getSetCookie?.() ?? [] };
}
const first = (j) => (Array.isArray(j) ? j[0] : j?.items?.[0]);

const stamp = randomInt(1, 9_000_000);
const trainer = { nid: nationalId(1_000_000 + stamp), mobile: `0919${String(1_000_000 + stamp).slice(-7)}` };
const state = { docIds: [] };

await step('API reachable (GET /api/health)', async () => {
  expectStatus(await call('GET', '/health'), 200, 'health');
});

await step('dev route GET /api/dev/last-sms is mounted (NODE_ENV=development, SMS_PROVIDER=fake)', async () => {
  const r = await call('GET', '/dev/last-sms?mobile=09000000000');
  // A mounted route answers 404 with a JSON body for an unknown mobile; a missing route answers Express "Cannot GET".
  if (r.status !== 404 || /Cannot GET/.test(r.text)) {
    throw new Error(`HTTP ${r.status}: restart the API from the current code, in development with SMS_PROVIDER=fake`);
  }
});

if (process.env.SMOKE_SKIP_SEED !== '1') {
  await step('seed smoke admin (pnpm --filter api seed:admin)', async () => {
    const r = spawnSync('pnpm', ['--filter', 'api', 'seed:admin'], {
      shell: true,
      encoding: 'utf8',
      timeout: 240_000,
      env: {
        ...process.env,
        INITIAL_ADMIN_NATIONAL_ID: ADMIN.nationalId,
        INITIAL_ADMIN_MOBILE: ADMIN.mobile,
        INITIAL_ADMIN_PASSWORD: ADMIN.password,
        INITIAL_ADMIN_FIRST_NAME: 'Smoke',
        INITIAL_ADMIN_LAST_NAME: 'Admin',
        INITIAL_ADMIN_FORCE_PASSWORD: '1',
      },
    });
    if (r.status !== 0) throw new Error(`exit ${r.status}: ${(r.stderr || r.stdout || '').trim().split('\n').slice(-3).join(' | ')}`);
  });
}

let geo = {};
await step('load province, city and sport (GET /api/geo/*, /api/sports)', async () => {
  const p = await call('GET', '/geo/provinces');
  expectStatus(p, 200, 'provinces');
  const province = first(p.json);
  if (!province) throw new Error('no provinces: run `pnpm --filter api seed:geo`');
  const provinceId = province.id ?? province._id;
  const c = await call('GET', `/geo/provinces/${provinceId}/cities`);
  expectStatus(c, 200, 'cities');
  const city = first(c.json);
  if (!city) throw new Error('province has no cities');
  const s = await call('GET', '/sports');
  expectStatus(s, 200, 'sports');
  const sport = first(s.json);
  if (!sport) throw new Error('no sports seeded');
  geo = { provinceId, cityId: city.id ?? city._id, sportId: sport.id ?? sport._id };
});

await step('register trainer: POST /registration/start', async () => {
  const r = await call('POST', '/registration/start', {
    body: {
      role: 'trainer',
      firstName: 'سارا',
      lastName: 'اسموک',
      nationalId: trainer.nid,
      birthDate: '1990-05-17',
      gender: 'female',
      mobile: trainer.mobile,
      password: TRAINER_PASSWORD,
      passwordConfirm: TRAINER_PASSWORD,
      ...geo,
      acceptTerms: true,
      roleFields: { level: 'درجه ۲', yearsOfExperience: 5 },
    },
  });
  expectStatus(r, 201, 'start');
  state.regToken = r.json?.registrationToken;
  if (!state.regToken) throw new Error('no registrationToken');
});

await step('read the OTP from the dev route and verify (POST /registration/verify-otp)', async () => {
  const sms = await call('GET', `/dev/last-sms?mobile=${trainer.mobile}`);
  expectStatus(sms, 200, 'last-sms');
  const code = sms.json?.token;
  if (!code) throw new Error('last SMS carries no token');
  expectStatus(await call('POST', '/registration/verify-otp', { token: state.regToken, body: { code } }), 200, 'verify-otp');
});

// Minimal files whose leading bytes pass the server-side magic-byte sniff.
const jpeg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n, n % 251)]);
const fixtures = { profile_photo: jpeg(1500), national_card: jpeg(2500), coaching_certificate: jpeg(3500) };

for (const [type, bytes] of Object.entries(fixtures)) {
  await step(`upload ${type}: upload-url, presigned POST, complete`, async () => {
    const u = await call('POST', '/documents/upload-url', {
      token: state.regToken,
      body: { type, fileName: `${type}.jpg`, size: bytes.length, mime: 'image/jpeg' },
    });
    expectStatus(u, 201, 'upload-url');
    const { documentId, upload } = u.json;
    const form = new FormData();
    for (const [k, v] of Object.entries(upload.fields)) form.append(k, v);
    form.append('file', new Blob([bytes], { type: 'image/jpeg' }), `${type}.jpg`);
    const put = await fetch(upload.url, { method: 'POST', body: form });
    if (put.status < 200 || put.status >= 300) throw new Error(`storage POST: HTTP ${put.status} ${(await put.text()).slice(0, 200)}`);
    const done = await call('POST', `/documents/${documentId}/complete`, { token: state.regToken });
    expectStatus(done, 200, 'complete');
    if (done.json?.status !== 'uploaded') throw new Error(`status ${done.json?.status}`);
    state.docIds.push(documentId);
  });
}

await step('submit registration (POST /registration/submit) -> pending_review', async () => {
  const r = await call('POST', '/registration/submit', { token: state.regToken, body: {} });
  expectStatus(r, 200, 'submit');
  if (r.json?.status !== 'pending_review') throw new Error(`status ${r.json?.status}`);
});

const webHeaders = { 'x-sakko-client': 'web', 'x-requested-with': 'sakko-web' };
let adminCookies = '';
await step('admin login in cookie mode (POST /auth/login)', async () => {
  const r = await call('POST', '/auth/login', { headers: webHeaders, body: { nationalId: ADMIN.nationalId, password: ADMIN.password } });
  expectStatus(r, 200, 'admin login');
  if (r.json?.accessToken) throw new Error('web mode leaked a token in the body');
  adminCookies = r.setCookie.map((c) => c.split(';')[0]).join('; ');
  if (!adminCookies) throw new Error('no cookies set');
  if (!r.setCookie.every((c) => /httponly/i.test(c))) throw new Error('a cookie is not HttpOnly');
});

await step('admin approves the three documents (POST /admin/documents/:id/approve)', async () => {
  if (state.docIds.length !== 3) throw new Error(`only ${state.docIds.length} documents were uploaded`);
  for (const id of state.docIds) {
    expectStatus(await call('POST', `/admin/documents/${id}/approve`, { headers: webHeaders, cookies: adminCookies, body: {} }), 200, `approve ${id}`);
  }
});

let trainerToken;
await step('trainer logs in (account approved)', async () => {
  const r = await call('POST', '/auth/login', { body: { nationalId: trainer.nid, password: TRAINER_PASSWORD } });
  expectStatus(r, 200, 'trainer login');
  trainerToken = r.json?.accessToken;
  if (!trainerToken) throw new Error('no accessToken');
});

await step('GET /api/panel/trainer/home -> 200', async () => {
  expectStatus(await call('GET', '/panel/trainer/home', { token: trainerToken }), 200, 'trainer home');
});

await step('GET /api/panel/student/home -> 403 for the trainer', async () => {
  expectStatus(await call('GET', '/panel/student/home', { token: trainerToken }), 403, 'student home');
});

console.log(`\n${total - failed}/${total} steps passed (trainer national ID ${trainer.nid})`);
process.exit(failed ? 1 : 0);
