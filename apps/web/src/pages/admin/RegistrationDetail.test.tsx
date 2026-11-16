import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RegistrationDetailPanel } from './components/RegistrationDetail';
import { adminRoutes, calls, detail, json, mockApi, renderWithProviders, type Route } from './test-utils';

beforeAll(() => {
  URL.createObjectURL = () => 'blob:mock';
  URL.revokeObjectURL = () => {};
});
afterEach(() => vi.unstubAllGlobals());

const decide = (status = 200, body: unknown = { id: 'a1' }): Route => (u, i) =>
  i.method === 'POST' && u.pathname.startsWith('/api/v1/admin/registrations/a1/') ? json(status, body) : undefined;

function open(extra: Route[] = [], d = detail()) {
  const onDecided = vi.fn();
  const onClose = vi.fn();
  const fn = mockApi(...extra, ...adminRoutes({ detail: d }));
  renderWithProviders(<RegistrationDetailPanel id="a1" onClose={onClose} onDecided={onDecided} />);
  return { fn, onDecided, onClose };
}

const posts = (fn: ReturnType<typeof mockApi>) => calls(fn, 'POST').map((c) => [c.url.pathname, c.body]);
const checklist = () => screen.getByRole('group', { name: 'چک‌لیست بررسی' });

describe('RegistrationDetailPanel', () => {
  it('shows the applicant file: name, role, submitted date, identity fields', async () => {
    open();
    expect(await screen.findByRole('heading', { name: 'علی رضایی' })).toBeInTheDocument();
    expect(screen.getByText(/درخواست نقش مربی/)).toBeInTheDocument();
    expect(screen.getByText('۲۲۸۰۱۹۴۷۶۷')).toBeInTheDocument();
    expect(screen.getByText('تکواندو، ووشو')).toBeInTheDocument();
    expect(screen.getByText('فارس، شیراز')).toBeInTheDocument();
    expect(screen.getByText('معتبر')).toBeInTheDocument();
    expect(screen.getByText('۰۹۱۲۰۰۰۰۰۰۱')).toBeInTheDocument();
  });

  it('a seller application shows the store name and description', async () => {
    const base = detail();
    open([], detail({ role: 'seller', data: { ...base.data, storeName: 'ورزش‌سرای پارس', storeDescription: 'لوازم رزمی' }, disciplineNames: [] }));
    expect(await screen.findByText(/درخواست نقش فروشنده/)).toBeInTheDocument();
    expect(screen.getByText('ورزش‌سرای پارس')).toBeInTheDocument();
    expect(screen.getByText('لوازم رزمی')).toBeInTheDocument();
  });

  it('pages through the documents with an authenticated preview', async () => {
    const { fn } = open();
    const viewer = await screen.findByRole('region', { name: 'مدارک' });
    expect(within(viewer).getByText('گواهی مربیگری')).toBeInTheDocument();
    expect(within(viewer).getByText(/PDF · ۱ از ۲/)).toBeInTheDocument();
    expect(await within(viewer).findByTitle('گواهی مربیگری')).toHaveAttribute('src', 'blob:mock');
    await userEvent.click(within(viewer).getByRole('button', { name: 'مدرک بعدی' }));
    expect(within(viewer).getByText('عکس ۳×۴')).toBeInTheDocument();
    expect(within(viewer).getByText(/۲ از ۲/)).toBeInTheDocument();
    expect(await within(viewer).findByRole('img', { name: 'عکس ۳×۴' })).toHaveAttribute('src', 'blob:mock');
    const fileCalls = calls(fn).filter((c) => c.url.pathname.startsWith('/api/v1/files/'));
    expect(fileCalls.map((c) => c.url.pathname)).toEqual(expect.arrayContaining(['/api/v1/files/f-cert']));
  });

  it('falls back to a placeholder when an image cannot be decoded (no broken image + alt text)', async () => {
    open();
    const photo = await screen.findByRole('img', { name: 'عکس علی رضایی' });
    fireEvent.error(photo);
    expect(screen.queryByRole('img', { name: 'عکس علی رضایی' })).not.toBeInTheDocument();
    const viewer = screen.getByRole('region', { name: 'مدارک' });
    await userEvent.click(within(viewer).getByRole('button', { name: 'مدرک بعدی' }));
    fireEvent.error(await within(viewer).findByRole('img', { name: 'عکس ۳×۴' }));
    expect(within(viewer).getByText('نمایش مدرک ممکن نشد.')).toBeInTheDocument();
  });

  it('enables approve only after every checklist item is marked OK', async () => {
    const { fn, onDecided } = open([decide()]);
    await screen.findByRole('heading', { name: 'علی رضایی' });
    const approve = screen.getByRole('button', { name: 'تأیید' });
    expect(approve).toBeDisabled();
    for (const b of within(checklist()).getAllByRole('button', { name: /^درست است/ })) await userEvent.click(b);
    expect(approve).toBeEnabled();
    await userEvent.click(approve);
    await waitFor(() => expect(onDecided).toHaveBeenCalledWith('a1'));
    expect(posts(fn)).toEqual([['/api/v1/admin/registrations/a1/approve', undefined]]);
  });

  it('reject requires a reason of at least 10 characters', async () => {
    const { fn, onDecided } = open([decide()]);
    await screen.findByRole('heading', { name: 'علی رضایی' });
    await userEvent.type(screen.getByLabelText('پیام به متقاضی'), 'ناقص');
    await userEvent.click(screen.getByRole('button', { name: 'رد' }));
    expect(screen.getByText('دلیل را حداقل در ۱۰ کاراکتر بنویسید.')).toBeInTheDocument();
    expect(posts(fn)).toEqual([]);

    await userEvent.type(screen.getByLabelText('پیام به متقاضی'), ' است و مدارک جعلی است');
    await userEvent.click(screen.getByRole('button', { name: 'رد' }));
    await waitFor(() => expect(onDecided).toHaveBeenCalledWith('a1'));
    expect(posts(fn)).toEqual([['/api/v1/admin/registrations/a1/reject', { message: 'ناقص است و مدارک جعلی است' }]]);
  });

  it('request correction sends the flagged items with notes and disables approve', async () => {
    const { fn, onDecided } = open([decide()]);
    await screen.findByRole('heading', { name: 'علی رضایی' });
    await userEvent.type(screen.getByLabelText('پیام به متقاضی'), 'تصویر گواهی خوانا نیست، دوباره بارگذاری کنید.');
    await userEvent.click(screen.getByRole('button', { name: 'درخواست اصلاح' }));
    expect(screen.getByText('حداقل یک بخش را برای اصلاح انتخاب کنید.')).toBeInTheDocument();
    expect(posts(fn)).toEqual([]);

    await userEvent.click(within(checklist()).getByRole('button', { name: 'نیاز به اصلاح: گواهی مربیگری خوانا و معتبر است' }));
    await userEvent.type(screen.getByLabelText('توضیح برای گواهی مربیگری'), 'تاریخ اعتبار دیده نمی‌شود');
    expect(screen.getByRole('button', { name: 'تأیید' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'درخواست اصلاح' }));
    await waitFor(() => expect(onDecided).toHaveBeenCalledWith('a1'));
    expect(posts(fn)).toEqual([
      [
        '/api/v1/admin/registrations/a1/request-correction',
        {
          message: 'تصویر گواهی خوانا نیست، دوباره بارگذاری کنید.',
          items: [{ key: 'certificate', note: 'تاریخ اعتبار دیده نمی‌شود' }],
        },
      ],
    ]);
  });

  it('shows the API error (e.g. already decided by another admin) and does not advance', async () => {
    const { onDecided } = open([decide(409, { statusCode: 409, code: 'NOT_PENDING', message: 'این درخواست قبلاً بررسی شده است.' })]);
    await screen.findByRole('heading', { name: 'علی رضایی' });
    await userEvent.type(screen.getByLabelText('پیام به متقاضی'), 'مدارک کامل نیست و ناخواناست');
    await userEvent.click(screen.getByRole('button', { name: 'رد' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('این درخواست قبلاً بررسی شده است.');
    expect(onDecided).not.toHaveBeenCalled();
  });

  it('shows the decision instead of actions for an application that is no longer pending', async () => {
    open([], detail({ status: 'correction_required', adminMessage: 'گواهی ناخواناست، لطفاً دوباره بفرستید.', decidedAt: '2026-11-15T08:00:00.000Z', items: [{ key: 'personal', status: 'ok' }, { key: 'certificate', status: 'rejected', note: 'ناخوانا' }] }));
    await screen.findByRole('heading', { name: 'علی رضایی' });
    expect(screen.getByText('گواهی ناخواناست، لطفاً دوباره بفرستید.')).toBeInTheDocument();
    expect(screen.getByText('ناخوانا')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تأیید' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('پیام به متقاضی')).not.toBeInTheDocument();
  });

  it('closes with the × button', async () => {
    const { onClose } = open();
    await screen.findByRole('heading', { name: 'علی رضایی' });
    await userEvent.click(screen.getByRole('button', { name: 'بستن پرونده' }));
    expect(onClose).toHaveBeenCalled();
  });
});
