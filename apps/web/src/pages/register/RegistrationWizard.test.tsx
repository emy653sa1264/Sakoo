import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { RegistrationWizard } from './RegistrationWizard';

const upload = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (orig) => ({ ...(await orig<typeof import('@/lib/api')>()), uploadFile: upload }));

const REFERENCE = {
  'GET /reference/provinces': () => [
    { id: 'fars', name: 'فارس' },
    { id: 'tehran', name: 'تهران' },
  ],
  'GET /reference/provinces/fars/cities': () => [
    { id: 'fars-shiraz', name: 'شیراز' },
    { id: 'fars-marvdasht', name: 'مرودشت' },
  ],
  'GET /reference/disciplines': () => [
    { id: 'taekwondo', name: 'تکواندو' },
    { id: 'wushu', name: 'ووشو' },
    { id: 'kungfu', name: 'کونگ‌فو' },
    { id: 'karate', name: 'کاراته' },
  ],
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  upload.mockImplementation(async (_k: string, f: File) => ({ id: `id-${f.name}`, mime: f.type, size: f.size, originalName: f.name }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  upload.mockReset();
});

const user = () => userEvent.setup();

async function pick(u: ReturnType<typeof user>, combobox: string, option: string) {
  await u.click(screen.getByRole('combobox', { name: combobox }));
  await u.click(await screen.findByRole('option', { name: option }));
}

async function fillPerson(u: ReturnType<typeof user>) {
  await u.type(screen.getByLabelText('نام'), 'علی');
  await u.type(screen.getByLabelText('نام خانوادگی'), 'رضایی');
  await u.type(screen.getByLabelText('کد ملی'), '0084575948');
}

describe('RegistrationWizard — coach', () => {
  it('walks role → info → docs → review and submits the payload', async () => {
    const u = user();
    const fetch = mockFetch({
      ...REFERENCE,
      'POST /registrations': () => ({ id: 'a1', trackingCode: '84217', status: 'pending' }),
    });
    const auth = fakeAuth({ user: me() });
    renderPage(<RegistrationWizard />, { path: '/register', auth });

    // role
    expect(screen.getByRole('heading', { name: 'با چه نقشی وارد می‌شوید؟' })).toBeInTheDocument();
    await u.click(screen.getByRole('radio', { name: /^مربی/ }));
    await u.click(screen.getByRole('button', { name: 'ادامه به‌عنوان مربی' }));

    // info: validation first
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === 'قدم ۲ از ۴، اطلاعات')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'ادامه' }));
    expect(screen.getAllByText('این فیلد الزامی است.')).toHaveLength(3);
    expect(screen.getByText('حداقل یک رشته را انتخاب کنید.')).toBeInTheDocument();
    expect(screen.getByLabelText('نام')).toHaveAttribute('aria-required', 'true');
    expect(screen.getByLabelText('کد ملی')).toHaveAttribute('aria-required', 'true');

    await fillPerson(u);
    await u.click(await screen.findByRole('button', { name: 'تکواندو' }));
    await u.click(screen.getByRole('button', { name: 'ووشو' }));
    await pick(u, 'استان', 'فارس');
    await pick(u, 'شهر', 'شیراز');
    await u.click(screen.getByRole('button', { name: 'ادامه' }));

    // docs: required documents carry aria-required, the optional national card does not
    expect(await screen.findByLabelText('عکس ۳×۴')).toHaveAttribute('aria-required', 'true');
    expect(screen.getByLabelText('کارت ملی (اختیاری)')).not.toHaveAttribute('aria-required');
    // docs: gated until required files are uploaded
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === 'قدم ۳ از ۴، مدارک')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ادامه پس از اتمام بارگذاری' })).toBeDisabled();
    await u.upload(screen.getByLabelText('عکس ۳×۴'), new File(['p'], 'me.jpg', { type: 'image/jpeg' }));
    await u.upload(screen.getByLabelText('گواهی مربیگری'), new File(['c'], 'cert.pdf', { type: 'application/pdf' }));
    await u.click(await screen.findByRole('button', { name: 'ادامه' }));

    // review
    expect(await screen.findByRole('heading', { name: 'اطلاعات را یک بار مرور کنید' })).toBeInTheDocument();
    const personal = screen.getByRole('region', { name: 'اطلاعات فردی' });
    expect(within(personal).getByText('علی رضایی')).toBeInTheDocument();
    expect(within(personal).getByText('تکواندو، ووشو')).toBeInTheDocument();
    expect(within(personal).getByText('فارس، شیراز')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /قوانین سایت/ })).toHaveAttribute('aria-required', 'true');
    await u.click(screen.getByRole('button', { name: 'ارسال برای بررسی' }));
    expect(screen.getByText('پذیرش قوانین الزامی است.')).toBeInTheDocument();
    await u.click(screen.getByRole('checkbox', { name: /قوانین سایت/ }));
    await u.click(screen.getByRole('button', { name: 'ارسال برای بررسی' }));

    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/register/status?new=a1'));
    const call = fetch.mock.calls.find((c) => String(c[0]).endsWith('/registrations'))!;
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      role: 'coach',
      termsAccepted: true,
      firstName: 'علی',
      lastName: 'رضایی',
      nationalId: '0084575948',
      disciplines: ['taekwondo', 'wushu'],
      provinceId: 'fars',
      cityId: 'fars-shiraz',
      photoFileId: 'id-me.jpg',
      certificateFileId: 'id-cert.pdf',
    });
    expect(auth.refreshMe).toHaveBeenCalled();
    expect(sessionStorage.getItem('seko.registerDraft.u1')).toBeNull();
  });

  it('allows at most three disciplines', async () => {
    const u = user();
    mockFetch(REFERENCE);
    renderPage(<RegistrationWizard />, { path: '/register?role=coach', pattern: '/register', auth: fakeAuth({ user: me() }) });
    for (const n of ['تکواندو', 'ووشو', 'کونگ‌فو']) await u.click(await screen.findByRole('button', { name: n }));
    expect(screen.getByRole('button', { name: 'کاراته' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'تکواندو' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows the server error on submit', async () => {
    const u = user();
    mockFetch({ ...REFERENCE, 'POST /registrations': () => apiError(409, 'APPLICATION_EXISTS', 'درخواست شما برای این نقش در حال بررسی است.') });
    sessionStorage.setItem(
      'seko.registerDraft.u1',
      JSON.stringify({
        step: 3,
        draft: {
          role: 'parent', firstName: 'سارا', lastName: 'احمدی', nationalId: '0084575948', provinceId: 'fars', cityId: 'fars-shiraz',
          disciplines: [], relation: 'mother', studentName: 'آرش احمدی', disciplineId: 'taekwondo', organizationName: '', position: '',
          coachCode: '', photoFileId: '', certificateFileId: '', licenseFileId: '', appointmentFileId: '', nationalCardFileId: '',
          termsAccepted: true, files: {},
        },
      }),
    );
    renderPage(<RegistrationWizard />, { path: '/register', auth: fakeAuth({ user: me() }) });
    await u.click(await screen.findByRole('button', { name: 'ارسال برای بررسی' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('درخواست شما برای این نقش در حال بررسی است.');
  });
});

describe('RegistrationWizard — seller', () => {
  it('asks for the store name, an optional description, the logo and an optional business licence', async () => {
    const u = user();
    const fetch = mockFetch({ ...REFERENCE, 'POST /registrations': () => ({ id: 'a2', trackingCode: '55555', status: 'pending' }) });
    renderPage(<RegistrationWizard />, { path: '/register', auth: fakeAuth({ user: me() }) });
    await u.click(screen.getByRole('radio', { name: /^فروشنده/ }));
    await u.click(screen.getByRole('button', { name: 'ادامه به‌عنوان فروشنده' }));
    await screen.findByLabelText('نام فروشگاه');
    expect(screen.getByLabelText('نام فروشگاه')).toHaveAttribute('aria-required', 'true');
    expect(screen.getByLabelText(/معرفی فروشگاه/)).not.toHaveAttribute('aria-required');
    await fillPerson(u);
    await u.type(screen.getByLabelText('نام فروشگاه'), 'ورزش‌سرای پارس');
    await pick(u, 'استان', 'فارس');
    await pick(u, 'شهر', 'شیراز');
    await u.click(screen.getByRole('button', { name: 'ادامه' }));
    expect(await screen.findByLabelText('لوگو یا عکس فروشگاه')).toHaveAttribute('aria-required', 'true');
    expect(screen.getByLabelText('جواز کسب (اختیاری)')).not.toHaveAttribute('aria-required');
    await u.upload(screen.getByLabelText('لوگو یا عکس فروشگاه'), new File(['p'], 'logo.png', { type: 'image/png' }));
    await u.click(await screen.findByRole('button', { name: 'ادامه' }));
    const personal = await screen.findByRole('region', { name: 'اطلاعات فردی' });
    expect(within(personal).getByText('ورزش‌سرای پارس')).toBeInTheDocument();
    await u.click(screen.getByRole('checkbox', { name: /قوانین سایت/ }));
    await u.click(screen.getByRole('button', { name: 'ارسال برای بررسی' }));
    await waitFor(() => expect(fetch.mock.calls.some((c) => String(c[0]).endsWith('/registrations'))).toBe(true));
    const call = fetch.mock.calls.find((c) => String(c[0]).endsWith('/registrations'))!;
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      role: 'seller',
      termsAccepted: true,
      firstName: 'علی',
      lastName: 'رضایی',
      nationalId: '0084575948',
      storeName: 'ورزش‌سرای پارس',
      provinceId: 'fars',
      cityId: 'fars-shiraz',
      photoFileId: 'id-logo.png',
    });
  });
});

describe('RegistrationWizard — role step', () => {
  it('disables roles the user already holds or has pending', () => {
    mockFetch(REFERENCE);
    const auth = fakeAuth({ user: me({ roles: [{ role: 'coach', status: 'approved' }, { role: 'parent', status: 'pending' }] }) });
    renderPage(<RegistrationWizard />, { path: '/register', auth });
    expect(screen.getByRole('radio', { name: /^مربی/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /والدین/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /هنرجو/ })).toBeEnabled();
  });
});

describe('RegistrationWizard — student', () => {
  it('finds a coach by name and selects them', async () => {
    const u = user();
    const fetch = mockFetch({
      ...REFERENCE,
      'GET /coaches/search': () => [
        { userId: 'c1', name: 'علی رضایی', coachCode: '4218', disciplines: ['تکواندو'], city: 'شیراز', photoFileId: 'p', verified: true },
        { userId: 'c2', name: 'مریم رضایی‌فر', coachCode: '3902', disciplines: ['تکواندو'], city: 'شیراز', photoFileId: 'p', verified: true },
      ],
    });
    renderPage(<RegistrationWizard />, { path: '/register?role=student', pattern: '/register', auth: fakeAuth({ user: me() }) });
    await fillPerson(u);
    await u.upload(screen.getByLabelText('عکس ۳×۴'), new File(['p'], 'me.jpg', { type: 'image/jpeg' }));
    // Under 18: a parent's number (not the student's own) and consent are needed too.
    expect(screen.queryByLabelText('موبایل پدر یا مادر')).not.toBeInTheDocument();
    await u.type(screen.getByLabelText('تاریخ تولد'), '1395/04/07');
    await u.type(screen.getByLabelText('موبایل پدر یا مادر'), '09121234567');
    await u.click(await screen.findByRole('button', { name: 'ادامه' }));
    expect(screen.getByText('رضایت پدر یا مادر الزامی است.')).toBeInTheDocument();
    await u.click(screen.getByRole('checkbox', { name: /پدر یا مادرم/ }));
    await u.click(screen.getByRole('button', { name: 'ادامه' }));
    expect(screen.queryByRole('heading', { name: 'مربی خود را پیدا کنید' })).not.toBeInTheDocument();
    await u.clear(screen.getByLabelText('موبایل پدر یا مادر'));
    await u.type(screen.getByLabelText('موبایل پدر یا مادر'), '09121234568');
    await u.click(screen.getByRole('button', { name: 'ادامه' }));

    expect(await screen.findByRole('heading', { name: 'مربی خود را پیدا کنید' })).toBeInTheDocument();
    // Before typing, the hint box is a white card so it stands out on the grey phone background (board 03).
    expect(screen.getByText('حداقل دو حرف از نام مربی را بنویسید یا فیلتر بگذارید.')).toHaveClass('bg-white');
    await u.type(screen.getByRole('searchbox', { name: 'جستجوی مربی' }), 'رضایی');
    await u.click(await screen.findByRole('radio', { name: /علی رضایی/ }, { timeout: 2000 }));
    const results = screen.getByRole('list', { name: 'نتایج جستجوی مربی' });
    expect(results.querySelector('img')).toHaveAttribute('src', '/api/v1/public/files/p');
    expect(fetch.mock.calls.some((c) => String(c[0]).includes('/coaches/search?q='))).toBe(true);
    await u.click(screen.getByRole('button', { name: 'انتخاب علی رضایی' }));
    expect(await screen.findByRole('heading', { name: 'اطلاعات را یک بار مرور کنید' })).toBeInTheDocument();
    expect(screen.getByText('علی رضایی · کد ۴۲۱۸')).toBeInTheDocument();
  });

  it('accepts a 4-digit coach code instead', async () => {
    const u = user();
    mockFetch(REFERENCE);
    sessionStorage.setItem(
      'seko.registerDraft.u1',
      JSON.stringify({
        step: 2,
        draft: {
          role: 'student', firstName: 'سارا', lastName: 'احمدی', nationalId: '0084575948', provinceId: '', cityId: '', disciplines: [],
          relation: '', studentName: '', disciplineId: '', organizationName: '', position: '', coachCode: '', photoFileId: 'p1',
          certificateFileId: '', licenseFileId: '', appointmentFileId: '', nationalCardFileId: '', termsAccepted: false, files: {},
        },
      }),
    );
    renderPage(<RegistrationWizard />, { path: '/register', auth: fakeAuth({ user: me() }) });
    await u.click(await screen.findByRole('tab', { name: 'وارد کردن کد' }));
    await u.type(screen.getByLabelText('کد مربی'), '۴۲');
    await u.click(screen.getByRole('button', { name: 'ادامه' }));
    expect(screen.getByText('باید ۴ رقم باشد.')).toBeInTheDocument();
    await u.type(screen.getByLabelText('کد مربی'), '۱۸');
    await u.click(screen.getByRole('button', { name: 'ادامه' }));
    expect(await screen.findByText('کد مربی ۴۲۱۸')).toBeInTheDocument();
  });
});

describe('RegistrationWizard — identity entered once', () => {
  const LOCK_HINT = 'این اطلاعات از نقش‌های قبلی شما آمده و قابل تغییر نیست؛ برای اصلاح با پشتیبانی در ارتباط باشید.';

  it('prefills and locks name and national id when the identity is verified', async () => {
    const u = user();
    mockFetch({
      ...REFERENCE,
      'GET /registrations/identity': () => ({ firstName: 'علی', lastName: 'رضایی', nationalId: '0084575948', locked: true }),
    });
    renderPage(<RegistrationWizard />, { path: '/register?role=parent', pattern: '/register', auth: fakeAuth({ user: me() }) });
    const first = screen.getByLabelText('نام');
    await waitFor(() => expect(first).toHaveValue('علی'));
    expect(screen.getByLabelText('نام خانوادگی')).toHaveValue('رضایی');
    const nid = screen.getByLabelText('کد ملی');
    expect(nid).toHaveValue('۰۰۸۴۵۷۵۹۴۸');
    for (const el of [first, screen.getByLabelText('نام خانوادگی'), nid]) {
      expect(el).toHaveAttribute('readonly');
      expect(el).not.toBeDisabled();
      expect(el).toHaveAttribute('aria-required', 'true');
    }
    expect(screen.getByText(LOCK_HINT)).toBeInTheDocument();
    await u.type(first, 'x');
    expect(first).toHaveValue('علی');
  });

  it('prefills without locking when not verified', async () => {
    mockFetch({ ...REFERENCE, 'GET /registrations/identity': () => ({ nationalId: '0084575948', locked: false }) });
    renderPage(<RegistrationWizard />, { path: '/register?role=parent', pattern: '/register', auth: fakeAuth({ user: me() }) });
    const nid = screen.getByLabelText('کد ملی');
    await waitFor(() => expect(nid).toHaveValue('۰۰۸۴۵۷۵۹۴۸'));
    expect(nid).not.toHaveAttribute('readonly');
    expect(screen.queryByText(LOCK_HINT)).toBeNull();
  });

  it('shows NATIONAL_ID_IN_USE on the national id field', async () => {
    const u = user();
    const msg = 'این کد ملی متعلق به حساب دیگری با شمارهٔ ۰۹۱۲•••۴۵۶ است. با همان حساب وارد شوید.';
    mockFetch({ ...REFERENCE, 'POST /registrations': () => apiError(409, 'NATIONAL_ID_IN_USE', msg) });
    sessionStorage.setItem(
      'seko.registerDraft.u1',
      JSON.stringify({
        step: 3,
        draft: {
          role: 'parent', firstName: 'سارا', lastName: 'احمدی', nationalId: '0084575948', provinceId: 'fars', cityId: 'fars-shiraz',
          disciplines: [], relation: 'mother', studentName: 'آرش احمدی', disciplineId: 'taekwondo', organizationName: '', position: '',
          coachCode: '', photoFileId: '', certificateFileId: '', licenseFileId: '', appointmentFileId: '', nationalCardFileId: '',
          termsAccepted: true, files: {},
        },
      }),
    );
    renderPage(<RegistrationWizard />, { path: '/register', auth: fakeAuth({ user: me() }) });
    await u.click(await screen.findByRole('button', { name: 'ارسال برای بررسی' }));
    const nid = await screen.findByLabelText('کد ملی');
    await waitFor(() => expect(nid).toHaveAttribute('aria-invalid', 'true'));
    expect(nid).toHaveAccessibleDescription(msg);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
