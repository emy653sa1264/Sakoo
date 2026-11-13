/** Shared helpers for the registration tests (fixtures, XHR fake, flow drivers). Never imported by production code. */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { json, loggedOut, renderApp, settingsWith, stubApi, type Handler } from '@/test-utils';
import { DOC_LABELS, DOC_TYPES, ROLE_DOCS, type Role } from './model';

export const NID = '0499370899';
export const BIRTH = '1380/05/10';
export const MOBILE = '09123456789';
export const PASSWORD = 'dummy-Pass-123';
export const TOKEN = 'reg-token-dummy';

export const PROVINCES = [
  { id: 'p1', name: 'استان یک', extra: 'ignored' },
  { id: 'p2', name: 'استان دو' },
];
export const CITIES: Record<string, { id: string; name: string }[]> = {
  p1: [
    { id: 'c1', name: 'كرمانشاه' }, // Arabic kaf in the data
    { id: 'c2', name: 'شیراز' },
    { id: 'c3', name: 'نیریز' },
    { id: 'c4', name: 'می‌بد' }, // contains a ZWNJ
  ],
  p2: [{ id: 'c9', name: 'شهر دو' }],
};
export const SPORTS = [
  { id: 's1', name: 'ورزش یک' },
  { id: 's2', name: 'ورزش دو' },
];

export const err = (status: number, code: string, message: string, details?: unknown, headers: Record<string, string> = {}) =>
  json(status, { code, message, ...(details === undefined ? {} : { details }) }, headers);

/** Default happy-path routes; tests override single keys. */
export function routes(over: Record<string, Handler> = {}): Record<string, Handler> {
  const docRoutes: Record<string, Handler> = {};
  for (const t of DOC_TYPES) {
    docRoutes[`POST /api/documents/d-${t}/complete`] = () => json(200, { id: `d-${t}`, type: t, status: 'uploaded' });
    docRoutes[`DELETE /api/documents/d-${t}`] = () => new Response(null, { status: 204 });
  }
  return {
    ...loggedOut,
    ...settingsWith({}),
    'GET /api/geo/provinces': () => json(200, PROVINCES),
    'GET /api/geo/provinces/p1/cities': () => json(200, CITIES.p1),
    'GET /api/geo/provinces/p2/cities': () => json(200, CITIES.p2),
    'GET /api/sports': () => json(200, SPORTS),
    'POST /api/registration/start': () => json(201, { registrationToken: TOKEN, expiresInSeconds: 3600 }),
    'POST /api/registration/resend-otp': () => json(202, { expiresInSeconds: 120, resendAfterSeconds: 30 }),
    'POST /api/registration/verify-otp': () => json(200, { verified: true }),
    'POST /api/registration/submit': () => json(200, { status: 'pending_review' }),
    'GET /api/documents': () => json(200, []),
    'POST /api/documents/upload-url': (c) => {
      const b = JSON.parse(c.body ?? '{}') as { type: string };
      return json(200, { documentId: `d-${b.type}`, upload: { url: 'https://storage.example.test/bucket', fields: { key: `k/${b.type}`, policy: 'p', signature: 's' } } });
    },
    ...docRoutes,
    ...over,
  };
}

export function setup(over: Record<string, Handler> = {}) {
  const api = stubApi(routes(over));
  const view = renderApp('/register');
  return { api, view };
}

// ---- XHR fake -----------------------------------------------------------------------------------

export class FakeXHR {
  static instances: FakeXHR[] = [];
  /** 'auto' answers every upload with `status` after one progress event; 'manual' waits for the test. */
  static mode: 'auto' | 'manual' = 'auto';
  static status = 204;
  method = '';
  url = '';
  withCredentials = false;
  timeout = 0;
  headers: Record<string, string> = {};
  body: FormData | null = null;
  status = 0;
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  constructor() {
    FakeXHR.instances.push(this);
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(k: string, v: string) {
    this.headers[k] = v;
  }
  abort() {
    this.onabort?.();
  }
  send(body: FormData) {
    this.body = body;
    if (FakeXHR.mode === 'auto') setTimeout(() => this.finish(FakeXHR.status, 50), 0);
  }
  progress(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total });
  }
  finish(status: number, percent = 100) {
    this.progress(percent, 100);
    this.status = status;
    this.onload?.();
  }
  fail() {
    this.onerror?.();
  }
  partNames(): string[] {
    return [...(this.body?.keys() ?? [])];
  }
  static reset(mode: 'auto' | 'manual' = 'auto', status = 204) {
    FakeXHR.instances = [];
    FakeXHR.mode = mode;
    FakeXHR.status = status;
  }
}
export const stubXhr = (mode: 'auto' | 'manual' = 'auto', status = 204) => {
  FakeXHR.reset(mode, status);
  vi.stubGlobal('XMLHttpRequest', FakeXHR);
};

export const file = (name: string, type: string, size = 1000) => new File([new Uint8Array(size)], name, { type });

// ---- drivers ------------------------------------------------------------------------------------

export const fill = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

export async function chooseRole(title: string) {
  const radio = await screen.findByRole('radio', { name: new RegExp(title) });
  fireEvent.click(radio);
  fireEvent.click(screen.getByRole('button', { name: 'ادامه' }));
  await screen.findByRole('heading', { name: /اطلاعات پایه/ });
}

export async function fillCommon(over: Partial<{ nid: string; mobile: string; birth: string; password: string; confirm: string }> = {}) {
  fill('نام', 'علی');
  fill('نام خانوادگی', 'رضایی');
  fill('کد ملی', over.nid ?? NID);
  fill(/تاریخ تولد/, over.birth ?? BIRTH);
  fireEvent.click(screen.getByRole('radio', { name: 'مرد' }));
  fill('شمارهٔ موبایل', over.mobile ?? MOBILE);
  fill('رمز عبور', over.password ?? PASSWORD);
  fill('تکرار رمز عبور', over.confirm ?? over.password ?? PASSWORD);
  await waitFor(() => expect(within(screen.getByLabelText('استان')).getAllByRole('option').length).toBeGreaterThan(1));
  fill('استان', 'p1');
  await waitFor(() => expect(screen.getByLabelText('شهر')).toBeEnabled());
  await waitFor(() => expect(within(screen.getByLabelText('شهر')).getAllByRole('option').length).toBeGreaterThan(1));
  fill('شهر', 'c2');
  await waitFor(() => expect(within(screen.getByLabelText('رشتهٔ ورزشی')).getAllByRole('option').length).toBeGreaterThan(1));
  fill('رشتهٔ ورزشی', 's1');
}

export async function toStep2(role: string) {
  await chooseRole(role);
  await fillCommon();
  fireEvent.click(screen.getByRole('button', { name: 'ادامه' }));
  await screen.findByRole('heading', { name: /اطلاعات تکمیلی/ });
}

const ROLE_VALUES: Record<Role, Record<string, string>> = {
  student: {},
  trainer: { 'سطح حکم': 'درجه ۲', 'سابقهٔ مربیگری (سال)': '5' },
  club_manager: { 'نام باشگاه': 'باشگاه آزمایشی', 'شمارهٔ پروانه': 'L-123', 'تاریخ صدور پروانه (شمسی)': '1400/01/01', 'تاریخ انقضای پروانه (شمسی)': '1499/12/29' },
  organization: { 'نام حقوقی': 'شرکت آزمایشی', 'شناسهٔ ملی': '10101010101', 'شمارهٔ ثبت': '12345', 'نام نماینده': 'نماینده', 'سمت نماینده': 'مدیرعامل' },
  referee: { 'سطح داوری': 'ملی', 'سابقهٔ داوری (سال)': '8', 'شمارهٔ حکم داوری': 'R-55' },
};

export function fillRoleFields(role: Role) {
  for (const [label, value] of Object.entries(ROLE_VALUES[role])) fill(label, value);
}

/** Step 2 -> account created -> documents step. */
export async function toDocuments(role: Role, title: string) {
  await toStep2(title);
  fillRoleFields(role);
  fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
  fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
  await screen.findByRole('heading', { name: /^مدارک/ });
}

export async function pickFile(label: string, f: File) {
  const input = screen.getByLabelText(new RegExp(`فایل ${label}`)) as HTMLInputElement;
  await act(async () => {
    fireEvent.change(input, { target: { files: [f] } });
  });
}

export async function uploadRequired(role: Role) {
  for (const t of ROLE_DOCS[role].required) {
    await pickFile(DOC_LABELS[t], file(`${t}.png`, 'image/png'));
    await waitFor(() => expect(screen.getByTestId(`doc-status-${t}`)).toHaveTextContent('بارگذاری شد'));
  }
}

export const callsTo = (api: ReturnType<typeof stubApi>, method: string, path: string) => api.calls.filter((c) => c.method === method && c.path === path);
export const bodyOf = (api: ReturnType<typeof stubApi>, method: string, path: string) => {
  const c = callsTo(api, method, path)[0];
  return c ? (JSON.parse(c.body ?? 'null') as Record<string, unknown>) : undefined;
};
