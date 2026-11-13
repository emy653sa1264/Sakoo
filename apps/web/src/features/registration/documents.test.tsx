import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json } from '@/test-utils';
import { DOC_LABELS, ROLES, ROLE_DOCS, ROLE_INFO } from './model';
import {
  FakeXHR, TOKEN, callsTo, err, file, pickFile, setup, stubXhr, toDocuments, uploadRequired,
} from './testkit';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  sessionStorage.clear();
  FakeXHR.reset();
});

const next = () => screen.getByRole('button', { name: 'ادامه به تأیید موبایل' });
const status = (t: string) => screen.getByTestId(`doc-status-${t}`);
const uploadCalls = (api: ReturnType<typeof setup>['api']) => callsTo(api, 'POST', '/api/documents/upload-url');

describe('documents checklist', () => {
  it.each(ROLES)('%s: required and optional documents are exactly the v1.1 list', async (role) => {
    stubXhr();
    setup();
    await toDocuments(role, ROLE_INFO[role].title);
    const items = within(screen.getByRole('list', { name: 'فهرست مدارک' })).getAllByRole('listitem');
    const got = items.map((li) => ({ name: within(li).getByRole('heading').textContent, required: within(li).queryByText('الزامی') !== null }));
    const want = [...ROLE_DOCS[role].required.map((t) => ({ name: DOC_LABELS[t], required: true })), ...ROLE_DOCS[role].optional.map((t) => ({ name: DOC_LABELS[t], required: false }))];
    expect(got).toEqual(want);
    expect(next()).toBeDisabled();
  }, 30_000);

  it('only the profile photo input offers the camera (capture); accepted formats follow the defaults', async () => {
    stubXhr();
    setup();
    await toDocuments('trainer', 'مربی');
    expect(screen.getByLabelText(/فایل عکس پروفایل/)).toHaveAttribute('capture', 'user');
    expect(screen.getByLabelText(/فایل عکس پروفایل/)).toHaveAttribute('accept', 'image/jpeg,image/png');
    expect(screen.getByLabelText(/فایل کارت ملی/)).not.toHaveAttribute('capture');
    expect(screen.getByLabelText(/فایل کارت ملی/)).toHaveAttribute('accept', 'image/jpeg,image/png,application/pdf');
  }, 30_000);

  it('limits come from GET /api/settings/public documents.limits when present', async () => {
    stubXhr();
    const { api } = setup({
      'GET /api/settings/public': () => json(200, { 'documents.limits': { profile_photo: { maxBytes: 1000, mime: ['image/png'] } } }),
    });
    await toDocuments('student', 'هنرجو');
    await waitFor(() => expect(screen.getByLabelText(/فایل عکس پروفایل/)).toHaveAttribute('accept', 'image/png'));
    await pickFile('عکس پروفایل', file('a.png', 'image/png', 1001));
    expect(await screen.findByText(/حجم فایل بیش از حد مجاز است/)).toBeInTheDocument();
    expect(uploadCalls(api)).toHaveLength(0);
  }, 30_000);
});

describe('local pre-validation: zero network on rejection', () => {
  it('an oversize file and a wrong format are rejected in Persian without any upload call', async () => {
    stubXhr();
    const { api } = setup();
    await toDocuments('student', 'هنرجو');
    const before = api.calls.length;
    await pickFile('عکس پروفایل', file('big.png', 'image/png', 2 * 1024 * 1024 + 1));
    expect(await screen.findByText('حجم فایل بیش از حد مجاز است (حداکثر ۲ مگابایت)')).toBeInTheDocument();
    await pickFile('عکس پروفایل', file('doc.pdf', 'application/pdf', 10));
    expect(await screen.findByText('فرمت فایل مجاز نیست؛ فرمت‌های مجاز: JPG، PNG')).toBeInTheDocument();
    await pickFile('عکس پروفایل', file('x.png', 'image/png', 0));
    expect(await screen.findByText('فایل خالی است')).toBeInTheDocument();
    expect(api.calls.length).toBe(before);
    expect(FakeXHR.instances).toHaveLength(0);
    expect(next()).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'تلاش دوباره' })).not.toBeInTheDocument(); // nothing to retry
  }, 30_000);
});

describe('upload flow', () => {
  it('upload-url -> XHR multipart (fields first, file LAST, no credentials) -> complete, with live progress', async () => {
    stubXhr('manual');
    const { api } = setup();
    await toDocuments('student', 'هنرجو');
    const png = file('me.png', 'image/png', 1500);
    await pickFile('عکس پروفایل', png);
    await waitFor(() => expect(FakeXHR.instances).toHaveLength(1));
    const xhr = FakeXHR.instances[0];

    const req = uploadCalls(api)[0];
    expect(JSON.parse(req.body ?? '{}')).toEqual({ type: 'profile_photo', fileName: 'me.png', size: 1500, mime: 'image/png' });
    expect(req.headers.get('authorization')).toBe(`Bearer ${TOKEN}`);

    expect(xhr.method).toBe('POST');
    expect(xhr.url).toBe('https://storage.example.test/bucket');
    expect(xhr.withCredentials).toBe(false);
    expect(xhr.headers).toEqual({}); // no Authorization or any other header on the cross-origin request
    expect(xhr.partNames()).toEqual(['key', 'policy', 'signature', 'file']);
    expect(xhr.body?.get('file')).toBeInstanceOf(File);
    expect(callsTo(api, 'POST', '/api/documents/d-profile_photo/complete')).toHaveLength(0); // not before the upload ends

    act(() => xhr.progress(30, 100));
    expect(screen.getByRole('progressbar', { name: /پیشرفت بارگذاری عکس پروفایل/ })).toHaveAttribute('value', '30');
    expect(screen.getByText('۳۰٪ بارگذاری شد')).toBeInTheDocument();
    expect(status('profile_photo')).toHaveTextContent('در حال بارگذاری');
    expect(next()).toBeDisabled();

    await act(async () => xhr.finish(204));
    await waitFor(() => expect(status('profile_photo')).toHaveTextContent('بارگذاری شد'));
    const done = callsTo(api, 'POST', '/api/documents/d-profile_photo/complete');
    expect(done).toHaveLength(1);
    expect(done[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(next()).toBeEnabled();
  }, 30_000);

  it('the storage rejecting the upload shows an error and offers retry, which uploads again', async () => {
    stubXhr('auto', 403);
    const { api } = setup();
    await toDocuments('student', 'هنرجو');
    await pickFile('عکس پروفایل', file('me.png', 'image/png'));
    expect(await screen.findByText('بارگذاری فایل ناموفق بود؛ لطفاً دوباره تلاش کنید')).toBeInTheDocument();
    expect(callsTo(api, 'POST', '/api/documents/d-profile_photo/complete')).toHaveLength(0);
    FakeXHR.status = 204;
    fireEvent.click(screen.getByRole('button', { name: 'تلاش دوباره' }));
    await waitFor(() => expect(status('profile_photo')).toHaveTextContent('بارگذاری شد'));
    expect(FakeXHR.instances).toHaveLength(2);
  }, 30_000);

  it('a network failure during the upload shows an error and never marks the document uploaded', async () => {
    stubXhr('manual');
    setup();
    await toDocuments('student', 'هنرجو');
    await pickFile('عکس پروفایل', file('me.png', 'image/png'));
    await waitFor(() => expect(FakeXHR.instances).toHaveLength(1));
    await act(async () => FakeXHR.instances[0].fail());
    expect(await screen.findByText('بارگذاری فایل ناموفق بود؛ لطفاً دوباره تلاش کنید')).toBeInTheDocument();
    expect(status('profile_photo')).not.toHaveTextContent('بارگذاری شد');
    expect(next()).toBeDisabled();
  }, 30_000);

  it.each([
    ['DOCUMENT_CONTENT_INVALID', 'محتوای فایل با فرمت اعلام‌شده مطابقت ندارد؛ لطفاً فایل دیگری انتخاب کنید'],
    ['DOCUMENT_TOO_LARGE', 'حجم فایل بیش از حد مجاز است؛ لطفاً فایل کوچک‌تری انتخاب کنید'],
  ])('server rejection %s at complete is shown in Persian and can be retried', async (code, message) => {
    stubXhr();
    let n = 0;
    const { api } = setup({
      'POST /api/documents/d-profile_photo/complete': () => (++n === 1 ? err(422, code, 'x') : json(200, { id: 'd-profile_photo', type: 'profile_photo', status: 'uploaded' })),
    });
    await toDocuments('student', 'هنرجو');
    await pickFile('عکس پروفایل', file('me.png', 'image/png'));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(next()).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'تلاش دوباره' }));
    await waitFor(() => expect(status('profile_photo')).toHaveTextContent('بارگذاری شد'));
    expect(uploadCalls(api)).toHaveLength(2);
  }, 30_000);

  it('DOCUMENT_TOO_LARGE at upload-url is shown and nothing is sent to storage', async () => {
    stubXhr();
    setup({ 'POST /api/documents/upload-url': () => err(422, 'DOCUMENT_TOO_LARGE', 'x') });
    await toDocuments('student', 'هنرجو');
    await pickFile('عکس پروفایل', file('me.png', 'image/png'));
    expect(await screen.findByText(/حجم فایل بیش از حد مجاز است؛ لطفاً/)).toBeInTheDocument();
    expect(FakeXHR.instances).toHaveLength(0);
  }, 30_000);

  it('a malformed upload-url answer is an error state (no XHR)', async () => {
    stubXhr();
    setup({ 'POST /api/documents/upload-url': () => json(200, { documentId: 'x', upload: { url: 'javascript:alert(1)', fields: {} } }) });
    await toDocuments('student', 'هنرجو');
    await pickFile('عکس پروفایل', file('me.png', 'image/png'));
    expect(await screen.findByText(/پاسخ نامعتبر/)).toBeInTheDocument();
    expect(FakeXHR.instances).toHaveLength(0);
  }, 30_000);

  it('replacing an uploaded document uploads again; remove calls DELETE and clears the status', async () => {
    stubXhr();
    const { api } = setup();
    await toDocuments('student', 'هنرجو');
    await pickFile('عکس پروفایل', file('a.png', 'image/png'));
    await waitFor(() => expect(status('profile_photo')).toHaveTextContent('بارگذاری شد'));
    await pickFile('عکس پروفایل', file('b.png', 'image/png')); // the input is now labelled «جایگزینی…»
    await waitFor(() => expect(uploadCalls(api)).toHaveLength(2));
    await waitFor(() => expect(status('profile_photo')).toHaveTextContent('بارگذاری شد'));
    expect(JSON.parse(uploadCalls(api)[1].body ?? '{}').fileName).toBe('b.png');

    fireEvent.click(screen.getByRole('button', { name: 'حذف عکس پروفایل' }));
    await waitFor(() => expect(status('profile_photo')).toHaveTextContent('بارگذاری نشده'));
    const del = callsTo(api, 'DELETE', '/api/documents/d-profile_photo');
    expect(del).toHaveLength(1);
    expect(del[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(next()).toBeDisabled();
  }, 30_000);

  it('a double-selection while an upload runs sends one upload-url request', async () => {
    stubXhr('manual');
    const { api } = setup();
    await toDocuments('student', 'هنرجو');
    const input = screen.getByLabelText(/فایل عکس پروفایل/);
    await act(async () => {
      fireEvent.change(input, { target: { files: [file('a.png', 'image/png')] } });
      fireEvent.change(input, { target: { files: [file('a.png', 'image/png')] } });
    });
    await waitFor(() => expect(FakeXHR.instances).toHaveLength(1));
    expect(uploadCalls(api)).toHaveLength(1);
  }, 30_000);

  it('offline: nothing is requested and the offline message is shown', async () => {
    stubXhr();
    const { api } = setup();
    await toDocuments('student', 'هنرجو');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await pickFile('عکس پروفایل', file('a.png', 'image/png'));
    expect(await screen.findByText('اتصال اینترنت برقرار نیست')).toBeInTheDocument();
    expect(uploadCalls(api)).toHaveLength(0);
  }, 30_000);

  it('401 during an upload ends the session: banner and restart at step 0', async () => {
    stubXhr();
    setup({ 'POST /api/documents/upload-url': () => err(401, 'UNAUTHENTICATED', 'x') });
    await toDocuments('student', 'هنرجو');
    await pickFile('عکس پروفایل', file('a.png', 'image/png'));
    expect(await screen.findByText(/نشست ثبت‌نام منقضی شده است/)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'نقش خود را انتخاب کنید' })).toBeInTheDocument();
  }, 30_000);

  it('statuses already on the server are shown (rejected with reason) and block Next', async () => {
    stubXhr();
    setup({ 'GET /api/documents': () => json(200, [{ id: 'd-profile_photo', type: 'profile_photo', status: 'rejected', rejectReason: 'تصویر ناخوانا' }, { id: 'z', type: 'mystery_type', status: 'uploaded' }]) });
    await toDocuments('student', 'هنرجو');
    expect(await screen.findByText('رد شد: تصویر ناخوانا')).toBeInTheDocument();
    expect(next()).toBeDisabled();
  }, 30_000);
});

describe('otp, terms and submit', () => {
  async function toOtp(role: 'student' | 'trainer' = 'student') {
    stubXhr();
    const title = role === 'student' ? 'هنرجو' : 'مربی';
    await toDocuments(role, title);
    await uploadRequired(role);
    fireEvent.click(next());
    await screen.findByRole('heading', { name: /^تأیید موبایل/ });
  }
  const fillCode = (v: string) => fireEvent.change(screen.getByLabelText('کد تأیید'), { target: { value: v } });
  const toTerms = async () => {
    fillCode('123456');
    fireEvent.click(screen.getByRole('button', { name: 'تأیید شماره' }));
    await screen.findByRole('heading', { name: /^قوانین/ });
  };

  it('sends the code with the bearer header and moves on; the code is never stored', async () => {
    const { api } = setup();
    await toOtp();
    fillCode('۹۷۵۳۱۰');
    expect(screen.getByLabelText('کد تأیید')).toHaveValue('975310');
    fireEvent.click(screen.getByRole('button', { name: 'تأیید شماره' }));
    await screen.findByRole('heading', { name: /^قوانین/ });
    const call = callsTo(api, 'POST', '/api/registration/verify-otp')[0];
    expect(JSON.parse(call.body ?? '{}')).toEqual({ code: '975310' });
    expect(call.headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('975310');
  }, 40_000);

  it('a short code is rejected inline with focus and no request; a wrong code shows the server message', async () => {
    const { api } = setup({ 'POST /api/registration/verify-otp': () => err(400, 'OTP_INVALID', 'کد تأیید نادرست است') });
    await toOtp();
    fillCode('12');
    fireEvent.click(screen.getByRole('button', { name: 'تأیید شماره' }));
    expect(await screen.findByText('کد تأیید باید ۶ رقم باشد')).toBeInTheDocument();
    expect(screen.getByLabelText('کد تأیید')).toHaveFocus();
    expect(callsTo(api, 'POST', '/api/registration/verify-otp')).toHaveLength(0);
    fillCode('111111');
    fireEvent.click(screen.getByRole('button', { name: 'تأیید شماره' }));
    const alert = await screen.findByText('کد تأیید نادرست است');
    await waitFor(() => expect(alert).toHaveFocus());
    expect(screen.getByLabelText('کد تأیید')).toHaveValue('');
  }, 40_000);

  it('resend: bearer header, countdown, disabled during OTP_LOCKED and after OTP_DAILY_LIMIT', async () => {
    let verifies = 0;
    const { api } = setup({
      'POST /api/registration/verify-otp': () => (++verifies === 1 ? err(429, 'OTP_LOCKED', 'قفل شد', undefined, { 'retry-after': '90' }) : json(200, { verified: true })),
      'POST /api/registration/resend-otp': (_c, n) => (n === 1 ? json(202, { expiresInSeconds: 120, resendAfterSeconds: 30 }) : err(429, 'OTP_DAILY_LIMIT', 'سقف روزانه')),
    });
    await toOtp();
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const resend = () => screen.getByRole('button', { name: /ارسال دوبارهٔ کد/ });
    expect(resend()).toBeEnabled();
    fireEvent.click(resend());
    fireEvent.click(resend()); // double click -> one request
    await vi.waitFor(() => expect(callsTo(api, 'POST', '/api/registration/resend-otp')).toHaveLength(1));
    expect(callsTo(api, 'POST', '/api/registration/resend-otp')[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
    await vi.waitFor(() => expect(resend()).toHaveTextContent(/۰۰:(۳۰|۲۹|۲۸)/));
    expect(resend()).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(resend()).toBeEnabled();
    // wrong code -> OTP_LOCKED keeps resend disabled even though the resend cooldown is over
    fillCode('111111');
    fireEvent.click(screen.getByRole('button', { name: 'تأیید شماره' }));
    await vi.waitFor(() => expect(screen.getByText('قفل شد')).toBeInTheDocument());
    expect(resend()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'تأیید شماره' })).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(90_000); });
    expect(resend()).toBeEnabled();
    fireEvent.click(resend());
    await vi.waitFor(() => expect(screen.getByText('سقف روزانه')).toBeInTheDocument());
    expect(resend()).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(24 * 3600_000); });
    expect(resend()).toBeDisabled();
  }, 40_000);

  it('terms step: no second checkbox; double-click sends ONE submit; success shows SLA and a login link, clears the draft', async () => {
    let release: (r: Response) => void = () => {};
    const gate = new Promise<Response>((r) => (release = r));
    const { api } = setup({ 'POST /api/registration/submit': () => gate });
    await toOtp('trainer');
    await toTerms();
    const submit = screen.getByRole('button', { name: 'ثبت نهایی' });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(submit).toBeEnabled();
    const link = screen.getByRole('link', { name: 'قوانین و شرایط استفاده' });
    expect(link).toHaveAttribute('href', '/terms');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText(/متن قوانین توسط مدیر سامانه ارائه می‌شود/)).toBeInTheDocument();
    fireEvent.click(submit);
    fireEvent.click(submit);
    fireEvent.submit(submit.closest('form')!);
    await waitFor(() => expect(callsTo(api, 'POST', '/api/registration/submit')).toHaveLength(1));
    release(json(200, { status: 'pending_review' }));
    expect(await screen.findByText(/مدارک شما در حال بررسی است/)).toBeInTheDocument();
    expect(screen.getByText('۳ روز کاری')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'ورود' })).toHaveAttribute('href', '/login');
    expect(callsTo(api, 'POST', '/api/registration/submit')).toHaveLength(1);
    expect(callsTo(api, 'POST', '/api/registration/submit')[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(sessionStorage.getItem('sakko.registration.draft.v1')).toBeNull();
    expect(api.calls.some((c) => c.path === '/api/auth/login' || c.path === '/api/auth/otp/verify')).toBe(false); // registration creates no session
  }, 40_000);

  it('a student is approved immediately', async () => {
    setup({ 'POST /api/registration/submit': () => json(200, { status: 'approved' }) });
    await toOtp();
    await toTerms();
    fireEvent.click(screen.getByRole('button', { name: 'ثبت نهایی' }));
    expect(await screen.findByText(/حساب هنرجو شما فعال شد/)).toBeInTheDocument();
  }, 40_000);

  it('DOCUMENTS_MISSING at submit names the missing documents on the submit step', async () => {
    setup({ 'POST /api/registration/submit': () => err(409, 'DOCUMENTS_MISSING', 'x', { missing: ['national_card', 'coaching_certificate'] }) });
    await toOtp('trainer');
    await toTerms();
    fireEvent.click(screen.getByRole('button', { name: 'ثبت نهایی' }));
    const box = await screen.findByText('این مدارک الزامی هنوز ثبت نشده‌اند:');
    expect(box.parentElement).toHaveTextContent('کارت ملی');
    expect(box.parentElement).toHaveTextContent('حکم مربیگری');
  }, 40_000);

  it('MOBILE_NOT_VERIFIED at submit returns to the OTP step with the message', async () => {
    setup({ 'POST /api/registration/submit': () => err(409, 'MOBILE_NOT_VERIFIED', 'x') });
    await toOtp();
    await toTerms();
    fireEvent.click(screen.getByRole('button', { name: 'ثبت نهایی' }));
    await screen.findByRole('heading', { name: /^تأیید موبایل/ });
    expect(await screen.findByText('شمارهٔ موبایل هنوز تأیید نشده است')).toBeInTheDocument();
  }, 40_000);

  it('offline at submit: message, no request, nothing reported as submitted', async () => {
    const { api } = setup();
    await toOtp();
    await toTerms();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: 'ثبت نهایی' }));
    expect(await screen.findByText('اتصال اینترنت برقرار نیست')).toBeInTheDocument();
    expect(callsTo(api, 'POST', '/api/registration/submit')).toHaveLength(0);
    expect(screen.queryByText(/در حال بررسی است/)).not.toBeInTheDocument();
  }, 40_000);

  it('a malformed submit answer is an error state', async () => {
    setup({ 'POST /api/registration/submit': () => json(200, { status: 'weird' }) });
    await toOtp();
    await toTerms();
    fireEvent.click(screen.getByRole('button', { name: 'ثبت نهایی' }));
    expect(await screen.findByText(/پاسخ نامعتبر/)).toBeInTheDocument();
  }, 40_000);

  it('the bearer header is present on every registration-token route and on no other request', async () => {
    const { api } = setup();
    await toOtp();
    await toTerms();
    fireEvent.click(screen.getByRole('button', { name: 'ثبت نهایی' }));
    await screen.findByText(/حساب هنرجو شما فعال شد|مدارک شما در حال بررسی است/);
    const tokenRoute = (p: string) => /^\/api\/registration\/(resend-otp|verify-otp|submit)$/.test(p) || p.startsWith('/api/documents');
    for (const c of api.calls) {
      const auth = c.headers.get('authorization');
      if (tokenRoute(c.path)) expect(auth, `${c.method} ${c.path}`).toBe(`Bearer ${TOKEN}`);
      else expect(auth, `${c.method} ${c.path}`).toBeNull();
    }
    expect(api.calls.filter((c) => tokenRoute(c.path)).length).toBeGreaterThanOrEqual(5);
    // the cross-origin storage request carries no cookies/headers either
    for (const x of FakeXHR.instances) {
      expect(x.withCredentials).toBe(false);
      expect(x.headers).toEqual({});
    }
  }, 40_000);
});

describe('client-side missing documents', () => {
  it('a trainer with only the photo uploaded sees the Persian labels of the missing required types', async () => {
    stubXhr();
    setup();
    await toDocuments('trainer', 'مربی');
    await pickFile('عکس پروفایل', file('a.png', 'image/png'));
    await waitFor(() => expect(status('profile_photo')).toHaveTextContent('بارگذاری شد'));
    const text = screen.getByTestId('docs-missing').textContent ?? '';
    expect(text).toContain('کارت ملی');
    expect(text).toContain('حکم مربیگری');
    expect(text).not.toContain('عکس پروفایل');
    expect(text).not.toContain('مدرک تحصیلی'); // optional
    expect(text).not.toMatch(/national_card|coaching_certificate/);
  }, 30_000);
});

describe('presigned URL policy', () => {
  it('accepts https and localhost http, rejects other plain http and non-http schemes', async () => {
    const { isAllowedUploadUrl } = await import('./api');
    expect(isAllowedUploadUrl('https://s.example.test/b')).toBe(true);
    expect(isAllowedUploadUrl('http://localhost:19000/b')).toBe(true);
    expect(isAllowedUploadUrl('http://127.0.0.1:9000/b')).toBe(true);
    expect(isAllowedUploadUrl('http://s.example.test/b')).toBe(import.meta.env.DEV);
    expect(isAllowedUploadUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedUploadUrl('not a url')).toBe(false);
  });
  it('the upload sets a timeout and does not start when already aborted', async () => {
    const { uploadToPresigned, UPLOAD_TIMEOUT_MS } = await import('./upload');
    stubXhr('manual');
    const ac = new AbortController();
    void uploadToPresigned({ url: 'https://s.example.test/b', fields: {} }, file('a.png', 'image/png'), () => {}, ac.signal).catch(() => {});
    expect(FakeXHR.instances[0].timeout).toBe(UPLOAD_TIMEOUT_MS);
    ac.abort();
    FakeXHR.reset('manual');
    const ac2 = new AbortController();
    ac2.abort();
    await expect(uploadToPresigned({ url: 'https://s.example.test/b', fields: {} }, file('a.png', 'image/png'), () => {}, ac2.signal)).rejects.toThrow();
    expect(FakeXHR.instances).toHaveLength(0);
  });
});
