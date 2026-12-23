import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import type { ApplicationDto } from '@/lib/queries';
import { RegistrationFixPage } from './RegistrationFixPage';

const upload = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (orig) => ({ ...(await orig<typeof import('@/lib/api')>()), uploadFile: upload }));

afterEach(() => {
  vi.unstubAllGlobals();
  upload.mockReset();
});

const APP: ApplicationDto = {
  id: 'a1',
  role: 'coach',
  status: 'correction_required',
  trackingCode: '84217',
  adminMessage: 'تصویر گواهی مربیگری خوانا نیست.',
  data: {
    firstName: 'علی', lastName: 'رضایی', nationalId: '0084575948', provinceId: 'fars', cityId: 'fars-shiraz',
    disciplines: ['taekwondo'], photoFileId: 'p1', certificateFileId: 'c1',
  },
  items: [
    { key: 'personal', status: 'ok' },
    { key: 'photo', status: 'ok' },
    { key: 'certificate', status: 'rejected', note: 'تاریخ اعتبار دیده نمی‌شود.' },
  ],
  history: [],
  submittedAt: '2026-11-16T06:42:00.000Z',
};

const REF = {
  'GET /reference/provinces': () => [{ id: 'fars', name: 'فارس' }],
  'GET /reference/provinces/fars/cities': () => [{ id: 'fars-shiraz', name: 'شیراز' }],
  'GET /reference/disciplines': () => [{ id: 'taekwondo', name: 'تکواندو' }],
};

describe('RegistrationFixPage', () => {
  it('only opens rejected items and PATCHes just the changed field', async () => {
    const u = userEvent.setup();
    upload.mockResolvedValue({ id: 'c2', mime: 'application/pdf', size: 2048, originalName: 'cert-new.pdf' });
    let patched: unknown;
    const auth = fakeAuth({ user: me() });
    mockFetch({
      ...REF,
      'GET /registrations/mine': () => [APP],
      'PATCH /registrations/a1': (body) => ((patched = body), { ...APP, status: 'pending' }),
    });
    renderPage(<RegistrationFixPage />, { path: '/register/fix/a1', pattern: '/register/fix/:id', auth });

    expect(await screen.findByRole('heading', { name: 'فقط یک مدرک باید اصلاح شود' })).toBeInTheDocument();
    expect(screen.getByText('تصویر گواهی مربیگری خوانا نیست.')).toBeInTheDocument();
    const cert = screen.getByRole('region', { name: 'گواهی مربیگری' });
    expect(within(cert).getByText('رد شد')).toBeInTheDocument();
    expect(within(cert).getByText('تاریخ اعتبار دیده نمی‌شود.')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'عکس ۳×۴' })).getByText('تأیید شد')).toBeInTheDocument();
    expect(screen.queryByLabelText('نام')).not.toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'ارسال دوباره' })).toBeDisabled();
    await u.upload(within(cert).getByLabelText('بارگذاری نسخهٔ جدید'), new File(['x'], 'cert-new.pdf', { type: 'application/pdf' }));
    await u.click(await screen.findByRole('button', { name: 'ارسال دوباره' }));

    await waitFor(() => expect(patched).toEqual({ certificateFileId: 'c2' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/register/status');
    expect(auth.refreshMe).toHaveBeenCalled();
  });

  it('lets the user edit personal info when that item was rejected', async () => {
    const u = userEvent.setup();
    let patched: unknown;
    mockFetch({
      ...REF,
      'GET /registrations/mine': () => [{ ...APP, items: [{ key: 'personal', status: 'rejected', note: 'نام خانوادگی اشتباه است.' }, { key: 'photo', status: 'ok' }] }],
      'PATCH /registrations/a1': (body) => ((patched = body), apiError(400, 'VALIDATION_ERROR', 'lastName: خطا')),
    });
    renderPage(<RegistrationFixPage />, { path: '/register/fix/a1', pattern: '/register/fix/:id', auth: fakeAuth({ user: me() }) });
    const last = await screen.findByLabelText('نام خانوادگی');
    await u.clear(last);
    await u.type(last, 'رضایی‌پور');
    await u.click(screen.getByRole('button', { name: 'ارسال دوباره' }));
    await waitFor(() => expect(patched).toEqual({ lastName: 'رضایی‌پور' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('lastName: خطا');
  });

  it('asks an old student application for the birth date even when only a document was rejected', async () => {
    const u = userEvent.setup();
    upload.mockResolvedValue({ id: 'p2', mime: 'image/jpeg', size: 2048, originalName: 'me.jpg' });
    let patched: unknown;
    mockFetch({
      ...REF,
      'GET /registrations/mine': () => [
        { ...APP, role: 'student', data: { firstName: 'علی', lastName: 'رضایی', nationalId: '0084575948', coachCode: '4218', photoFileId: 'p1' }, items: [{ key: 'personal', status: 'ok' }, { key: 'photo', status: 'rejected' }] },
      ],
      'PATCH /registrations/a1': (body) => ((patched = body), { ...APP, status: 'pending' }),
    });
    renderPage(<RegistrationFixPage />, { path: '/register/fix/a1', pattern: '/register/fix/:id', auth: fakeAuth({ user: me() }) });
    await u.upload(await screen.findByLabelText('بارگذاری نسخهٔ جدید'), new File(['x'], 'me.jpg', { type: 'image/jpeg' }));
    await u.type(screen.getByLabelText('تاریخ تولد'), '1370/01/01');
    await u.click(await screen.findByRole('button', { name: 'ارسال دوباره' }));
    await waitFor(() => expect(patched).toEqual({ photoFileId: 'p2', birthDate: '1991-03-21' }));
  });

  it('explains when the application is not editable', async () => {
    mockFetch({ ...REF, 'GET /registrations/mine': () => [{ ...APP, status: 'pending' }] });
    renderPage(<RegistrationFixPage />, { path: '/register/fix/a1', pattern: '/register/fix/:id', auth: fakeAuth({ user: me() }) });
    expect(await screen.findByText('این درخواست فعلاً نیازی به اصلاح ندارد.')).toBeInTheDocument();
  });
});
