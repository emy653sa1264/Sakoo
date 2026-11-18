import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiError, mockFetch, renderPage } from '@/test/render';
import MySpacesPage from './MySpacesPage';
import SpaceFormPage from './SpaceFormPage';

const upload = vi.fn();
vi.mock('@/lib/api', async (orig) => ({ ...(await orig<typeof import('@/lib/api')>()), uploadFile: (...a: unknown[]) => upload(...a) }));
vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => {
  URL.createObjectURL ??= () => 'blob:x';
  URL.revokeObjectURL ??= () => {};
});
afterEach(() => {
  vi.unstubAllGlobals();
  upload.mockReset();
});

const sports = [{ id: 'taekwondo', name: 'تکواندو' }];
const reference = {
  'GET /reference/disciplines': () => sports,
  'GET /reference/provinces': () => [{ id: 'fars', name: 'فارس' }],
  'GET /reference/provinces/fars/cities': () => [{ id: 'fars-shiraz', name: 'شیراز' }],
  'GET /files/f1': () => new Response(new Blob(['x'], { type: 'image/jpeg' }), { status: 200 }),
};
const space = (over: object = {}) => ({
  id: 's1', name: 'سالن A', ownerKind: 'club', ownerName: 'رضا', sportId: 'taekwondo', address: 'شیراز', provinceId: 'fars', cityId: 'fars-shiraz',
  imageFileIds: ['f1'], imageUrls: ['/api/v1/public/files/f1'], equipment: [], capacity: 10, pricingType: 'hourly', basePrice: 300000,
  schedule: [{ day: 0, start: '08:00', end: '10:00' }], status: 'published', createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z', ...over,
});

describe('MySpacesPage', () => {
  it('shows each space with its status pill and the rejection reason', async () => {
    mockFetch({
      ...reference,
      'GET /spaces/mine': () => [
        space({ id: 'a', name: 'منتشر' }),
        space({ id: 'b', name: 'منتظر', status: 'pending' }),
        space({ id: 'c', name: 'ردی', status: 'rejected', rejectionReason: 'تصویر ناکافی' }),
        space({ id: 'd', name: 'خاموش', status: 'inactive' }),
      ],
    });
    renderPage(<MySpacesPage />, { path: '/club/spaces' });
    expect(await screen.findByText('منتشرشده')).toBeInTheDocument();
    expect(screen.getByText('در انتظار تأیید')).toBeInTheDocument();
    expect(screen.getByText('ردشده')).toBeInTheDocument();
    expect(screen.getByText(/تصویر ناکافی/)).toBeInTheDocument();
    expect(screen.getByText('غیرفعال')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /فضای جدید/ })).toHaveAttribute('href', '/club/spaces/new');
  });

  it('toggles an inactive space back on', async () => {
    let called: unknown;
    mockFetch({
      ...reference,
      'GET /spaces/mine': () => [space({ status: 'inactive' })],
      'POST /spaces/mine/s1/active': (b) => ((called = b), space()),
    });
    renderPage(<MySpacesPage />, { path: '/club/spaces' });
    await userEvent.click(await screen.findByRole('button', { name: 'فعال‌سازی' }));
    await waitFor(() => expect(called).toEqual({ active: true }));
  });
});

describe('SpaceFormPage', () => {
  const fill = async () => {
    await userEvent.type(screen.getByLabelText('نام فضا'), 'سالن C');
    await userEvent.selectOptions(screen.getByLabelText('رشته'), 'taekwondo');
    await userEvent.type(screen.getByLabelText('ظرفیت'), '15');
    await userEvent.type(screen.getByLabelText('قیمت پایه (تومان)'), '300000');
    await userEvent.selectOptions(screen.getByLabelText('استان'), 'fars');
    await screen.findByRole('option', { name: 'شیراز' });
    await userEvent.selectOptions(screen.getByLabelText('شهر'), 'fars-shiraz');
    await userEvent.type(screen.getByLabelText('آدرس'), 'شیراز، معالی‌آباد');
  };
  const addImage = () => userEvent.upload(screen.getByLabelText('افزودن تصویر فضا', { selector: 'input' }), new File(['x'], 'a.jpg', { type: 'image/jpeg' }));
  const SUBMIT = 'ارسال برای تأیید ادمین';

  it('blocks submit until valid, marks required fields, and posts the input', async () => {
    upload.mockResolvedValue({ id: 'f1', mime: 'image/jpeg', size: 1, originalName: 'a.jpg' });
    let posted: unknown;
    mockFetch({ ...reference, 'POST /spaces/mine': (b) => ((posted = b), space({ status: 'pending' })), 'GET /spaces/mine': () => [] });
    renderPage(<SpaceFormPage />, { path: '/club/spaces/new', pattern: '/club/spaces/new' });
    const submit = await screen.findByRole('button', { name: SUBMIT });
    expect(submit).toBeDisabled();
    expect(screen.getByLabelText('نام فضا')).toHaveAttribute('aria-required', 'true');
    await fill();
    expect(submit).toBeDisabled(); // no image yet
    await addImage();
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);
    await waitFor(() => expect(posted).toMatchObject({ name: 'سالن C', sportId: 'taekwondo', capacity: 15, basePrice: 300000, imageFileIds: ['f1'], schedule: [{ day: 0, start: '08:00', end: '10:00' }] }));
  });

  it('adds and removes schedule windows', async () => {
    mockFetch({ ...reference });
    renderPage(<SpaceFormPage />, { path: '/club/spaces/new', pattern: '/club/spaces/new' });
    await screen.findByText(/برنامهٔ هفتگی/);
    expect(screen.getAllByRole('group', { name: /^بازه/ })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'افزودن بازه' }));
    expect(screen.getAllByRole('group', { name: /^بازه/ })).toHaveLength(2);
    await userEvent.click(screen.getByRole('button', { name: 'حذف بازه ۱' }));
    expect(screen.getAllByRole('group', { name: /^بازه/ })).toHaveLength(1);
  });

  it('shows the server Persian error', async () => {
    upload.mockResolvedValue({ id: 'f1', mime: 'image/jpeg', size: 1, originalName: 'a.jpg' });
    mockFetch({ ...reference, 'POST /spaces/mine': () => apiError(403, 'CLUB_PROFILE_REQUIRED', 'ابتدا مشخصات باشگاه را ثبت کنید.') });
    renderPage(<SpaceFormPage />, { path: '/club/spaces/new', pattern: '/club/spaces/new' });
    await screen.findByRole('button', { name: SUBMIT });
    await fill();
    await addImage();
    const submit = screen.getByRole('button', { name: SUBMIT });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('ابتدا مشخصات باشگاه را ثبت کنید.');
  });
});
