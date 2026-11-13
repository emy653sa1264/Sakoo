import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HEALTH, json, meAs, renderApp, stubApi, userOf, type Call, type Handler } from '@/test-utils';
import { SMS_PARAMS, templateErrors } from './model';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const GET = 'GET /api/admin/settings';
const MiB = 1024 * 1024;
const settings = () => ({
  'documents.limits': {
    national_card: { maxBytes: 5 * MiB, mime: ['image/jpeg', 'image/png'] },
    coaching_certificate: { maxBytes: 10 * MiB, mime: ['application/pdf'] },
  },
  'otp.limits': { ttlSeconds: 120, resend: { perHour: 5 } },
  'sms.limits': {
    quietHours: { start: '22:00', end: '08:00' },
    perTemplate: { 'SMS-01': { enabled: true, dailyCap: 5 }, 'SMS-02': { enabled: false, dailyCap: 3 } },
  },
  'sms.templates': { 'SMS-01': 'خوش آمدید', 'SMS-02': 'کد شما {code} است' },
  'contact.info': {
    address: 'تهران', phone: '', mobile: '', email: '', hours: '', instagram: '', telegram: '', youtube: '',
    aparat: '', inamadUrl: '', registrationNumber: '', introText: '',
  },
  'app.versionPolicy': { minSupportedBuild: 10 },
});
const echo: Handler = (c) => json(200, { key: c.path.split('/').pop(), value: JSON.parse(c.body!).value });
const key = (k: string) => `PUT /api/admin/settings/${k}`;
const base = (extra: Record<string, Handler> = {}, role = 'super_admin', data: unknown = settings()) => ({
  ...HEALTH,
  ...meAs(userOf(role)),
  [GET]: () => json(200, data),
  ...extra,
});
const puts = (calls: Call[]) => calls.filter((c) => c.method === 'PUT');
const bodyOf = (c: Call) => JSON.parse(c.body ?? 'null');
const setVal = (el: HTMLElement, v: string) => fireEvent.change(el, { target: { value: v } });
const saveBtn = (form: HTMLElement) => within(form).getByRole('button', { name: 'ذخیره' });

async function open(tab: string, extra: Record<string, Handler> = {}, data: unknown = settings()) {
  const u = userEvent.setup();
  const stub = stubApi(base(extra, 'super_admin', data));
  renderApp('/settings');
  await u.click(await screen.findByRole('tab', { name: tab }));
  return { u, ...stub };
}

describe('settings page', () => {
  it('save is disabled while pristine; tabs switch sections', async () => {
    const { u } = await open('مدارک');
    expect(saveBtn(screen.getByRole('form', { name: 'محدودیت مدارک' }))).toBeDisabled();
    await u.click(screen.getByRole('tab', { name: 'برنامه' }));
    expect(screen.getByLabelText('حداقل شمارهٔ ساخت پشتیبانی‌شده')).toHaveValue('10');
  });

  it.each(['support', 'finance_admin', 'content_admin'])('%s sees Forbidden with zero settings requests', async (role) => {
    const { calls } = stubApi(base({}, role));
    renderApp('/settings');
    expect(await screen.findByRole('heading', { name: 'دسترسی ندارید' })).toBeInTheDocument();
    expect(calls.filter((c) => c.path.startsWith('/api/admin'))).toHaveLength(0);
  });

  it('a 403 on load shows Forbidden; a schema mismatch shows the ErrorState', async () => {
    stubApi(base({ [GET]: () => json(403, { code: 'FORBIDDEN', message: 'ممنوع' }) }));
    renderApp('/settings');
    expect(await screen.findByRole('heading', { name: 'دسترسی ندارید' })).toBeInTheDocument();
    cleanup();
    stubApi(base({}, 'super_admin', { ...settings(), 'app.versionPolicy': { minSupportedBuild: 'x' } }));
    renderApp('/settings');
    expect(await screen.findByText('خطایی رخ داد')).toBeInTheDocument();
  });

  it('OTP limits are read-only: no inputs and no save', async () => {
    const { u } = await open('OTP');
    expect(screen.getByText('ttlSeconds')).toBeInTheDocument();
    expect(screen.getByText('120')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ذخیره' })).not.toBeInTheDocument();
    await u.click(screen.getByRole('tab', { name: 'مدارک' }));
  });
});

describe('documents.limits', () => {
  it('blocks 0, >50, junk and no-format with Persian messages and zero PUT', async () => {
    const { calls } = await open('مدارک');
    const form = screen.getByRole('form', { name: 'محدودیت مدارک' });
    const size = within(form).getByLabelText('حداکثر حجم کارت ملی (مگابایت)');
    for (const bad of ['0', '51', 'abc', '-1', '']) {
      setVal(size, bad);
      expect(await within(form).findByText('حجم باید عددی بین ۰٫۱ تا ۵۰ مگابایت باشد')).toBeInTheDocument();
      expect(saveBtn(form)).toBeDisabled();
    }
    setVal(size, '5');
    fireEvent.click(within(form).getByRole('checkbox', { name: 'JPEG برای کارت ملی' }));
    fireEvent.click(within(form).getByRole('checkbox', { name: 'PNG برای کارت ملی' }));
    expect(within(form).getByText('دست‌کم یک قالب مجاز باید انتخاب شود')).toBeInTheDocument();
    expect(saveBtn(form)).toBeDisabled();
    fireEvent.submit(form);
    expect(puts(calls)).toHaveLength(0);
  });

  it('converts MB to bytes and sends exactly {value} for only documents.limits', async () => {
    const { u, calls } = await open('مدارک', { [key('documents.limits')]: echo });
    const form = screen.getByRole('form', { name: 'محدودیت مدارک' });
    setVal(within(form).getByLabelText('حداکثر حجم کارت ملی (مگابایت)'), '2.5');
    await u.click(within(form).getByRole('checkbox', { name: 'PDF برای کارت ملی' }));
    await u.click(saveBtn(form));
    expect(await within(form).findByText('ذخیره شد')).toBeInTheDocument();
    const sent = puts(calls);
    expect(sent.map((c) => c.path)).toEqual(['/api/admin/settings/documents.limits']);
    expect(bodyOf(sent[0])).toEqual({
      value: {
        national_card: { maxBytes: 2.5 * MiB, mime: ['image/jpeg', 'image/png', 'application/pdf'] },
        coaching_certificate: { maxBytes: 10 * MiB, mime: ['application/pdf'] },
      },
    });
    expect(saveBtn(form)).toBeDisabled();
  });

  it('shows the server Persian message on 422 and keeps the form editable', async () => {
    const { u } = await open('مدارک', { [key('documents.limits')]: () => json(422, { code: 'VALIDATION', message: 'حد مجاز نامعتبر است' }) });
    const form = screen.getByRole('form', { name: 'محدودیت مدارک' });
    setVal(within(form).getByLabelText('حداکثر حجم کارت ملی (مگابایت)'), '3');
    await u.click(saveBtn(form));
    expect(await within(form).findByText('حد مجاز نامعتبر است')).toBeInTheDocument();
    expect(saveBtn(form)).toBeEnabled();
  });

  it('a double submit sends one request and shows the saving state', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const { calls } = await open('مدارک', { [key('documents.limits')]: async (c) => { await gate; return echo(c, 1); } });
    const form = screen.getByRole('form', { name: 'محدودیت مدارک' });
    setVal(within(form).getByLabelText('حداکثر حجم کارت ملی (مگابایت)'), '3');
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(await within(form).findByText('در حال ذخیره…')).toBeInTheDocument();
    expect(saveBtn(form)).toBeDisabled();
    release();
    expect(await within(form).findByText('ذخیره شد')).toBeInTheDocument();
    expect(puts(calls)).toHaveLength(1);
  });
});

describe('sms.limits', () => {
  it('requires start < end, HH:MM format and caps 1..50', async () => {
    const { calls } = await open('پیامک');
    const form = screen.getByRole('form', { name: 'محدودیت پیامک' });
    // seed 22:00 -> 08:00 is start > end: invalid until fixed
    setVal(within(form).getByLabelText('شروع سکوت'), '09:00');
    setVal(within(form).getByLabelText('پایان سکوت'), '08:00');
    expect(within(form).getByText('ساعت شروع باید قبل از ساعت پایان باشد')).toBeInTheDocument();
    setVal(within(form).getByLabelText('پایان سکوت'), '25:00');
    expect(within(form).getByText('ساعت را به‌صورت HH:MM (۲۴ ساعته) وارد کنید')).toBeInTheDocument();
    setVal(within(form).getByLabelText('پایان سکوت'), '10:00');
    expect(saveBtn(form)).toBeEnabled();
    for (const bad of ['0', '51', 'x']) {
      setVal(within(form).getByLabelText('سقف روزانه SMS-01'), bad);
      expect(within(form).getByText('سقف روزانه باید عدد صحیح بین ۱ تا ۵۰ باشد')).toBeInTheDocument();
      expect(saveBtn(form)).toBeDisabled();
    }
    fireEvent.submit(form);
    expect(puts(calls)).toHaveLength(0);
  });

  it('saves {quietHours, perTemplate} for sms.limits only', async () => {
    const { u, calls } = await open('پیامک', { [key('sms.limits')]: echo });
    const form = screen.getByRole('form', { name: 'محدودیت پیامک' });
    setVal(within(form).getByLabelText('شروع سکوت'), '۰۱:۰۰');
    await u.click(within(form).getByRole('checkbox', { name: 'فعال بودن SMS-02' }));
    setVal(within(form).getByLabelText('سقف روزانه SMS-02'), '۷');
    await u.click(saveBtn(form));
    expect(await within(form).findByText('ذخیره شد')).toBeInTheDocument();
    expect(puts(calls).map((c) => c.path)).toEqual(['/api/admin/settings/sms.limits']);
    expect(bodyOf(puts(calls)[0])).toEqual({
      value: {
        quietHours: { start: '01:00', end: '08:00' },
        perTemplate: { 'SMS-01': { enabled: true, dailyCap: 5 }, 'SMS-02': { enabled: true, dailyCap: 7 } },
      },
    });
  });
});

describe('sms.templates', () => {
  const tpl = (code: string) => screen.getByLabelText(`قالب ${code}`);

  it('flags an unknown {foo}, a missing required {code}, emoji, empty and >300, with zero PUT', async () => {
    const { calls } = await open('پیامک');
    const form = screen.getByRole('form', { name: 'متن پیامک‌ها' });
    setVal(tpl('SMS-01'), 'سلام {foo}');
    expect(within(form).getByText('پارامتر «{foo}» برای این پیام مجاز نیست')).toBeInTheDocument();
    setVal(tpl('SMS-02'), 'کد شما ارسال شد');
    expect(within(form).getByText('پارامتر «{code}» باید در متن باشد')).toBeInTheDocument();
    setVal(tpl('SMS-02'), 'کد {code} 😀');
    expect(within(form).getByText(/شکلک/)).toBeInTheDocument();
    setVal(tpl('SMS-02'), '   ');
    expect(within(form).getByText('متن پیام نمی‌تواند خالی باشد')).toBeInTheDocument();
    setVal(tpl('SMS-02'), `{code}${'ا'.repeat(300)}`);
    expect(within(form).getByText('متن پیام نباید بیشتر از ۳۰۰ نویسه باشد')).toBeInTheDocument();
    expect(saveBtn(form)).toBeDisabled();
    fireEvent.submit(form);
    expect(puts(calls)).toHaveLength(0);
  });

  it('live validation clears when fixed and a valid edit sends the whole record for sms.templates only', async () => {
    const { u, calls } = await open('پیامک', { [key('sms.templates')]: echo });
    const form = screen.getByRole('form', { name: 'متن پیامک‌ها' });
    setVal(tpl('SMS-01'), 'سلام {foo}');
    setVal(tpl('SMS-01'), 'سلام دوباره');
    expect(within(form).queryByText(/مجاز نیست/)).not.toBeInTheDocument();
    await u.click(saveBtn(form));
    expect(await within(form).findByText('ذخیره شد')).toBeInTheDocument();
    expect(puts(calls).map((c) => c.path)).toEqual(['/api/admin/settings/sms.templates']);
    expect(bodyOf(puts(calls)[0])).toEqual({ value: { 'SMS-01': 'سلام دوباره', 'SMS-02': 'کد شما {code} است' } });
  });

  it('the per-code allowed-params map covers SMS-01..15 exactly and drives the rules', () => {
    expect(Object.keys(SMS_PARAMS)).toEqual(Array.from({ length: 15 }, (_, i) => `SMS-${String(i + 1).padStart(2, '0')}`));
    expect(templateErrors('SMS-05', 'نوع {type} کد {code}')).toEqual([]);
    expect(templateErrors('SMS-05', 'نوع {type}')).toEqual(['پارامتر «{code}» باید در متن باشد']);
    expect(templateErrors('SMS-09', 'ماه {month} مبلغ {amount} {id}')).toEqual(['پارامتر «{id}» برای این پیام مجاز نیست']);
    expect(templateErrors('SMS-13', 'سلام')).toEqual([]);
    expect(templateErrors('SMS-13', 'سلام {')[0]).toMatch(/آکولاد/);
  });
});

describe('contact.info', () => {
  it('allows all-empty fields and rejects javascript: / non-http URLs, bad email and phone chars', async () => {
    const { calls } = await open('تماس');
    const form = screen.getByRole('form', { name: 'اطلاعات تماس' });
    setVal(within(form).getByLabelText('اینستاگرام'), 'javascript:alert(1)');
    expect(within(form).getAllByText('فقط نشانی http یا https مجاز است')).toHaveLength(1);
    setVal(within(form).getByLabelText('اینستاگرام'), 'ftp://x.ir');
    expect(within(form).getByText('فقط نشانی http یا https مجاز است')).toBeInTheDocument();
    setVal(within(form).getByLabelText('ایمیل'), 'not-an-email');
    expect(within(form).getByText('ایمیل معتبر نیست')).toBeInTheDocument();
    setVal(within(form).getByLabelText('تلفن'), 'abc');
    expect(within(form).getByText(/تلفن فقط می‌تواند/)).toBeInTheDocument();
    expect(saveBtn(form)).toBeDisabled();
    fireEvent.submit(form);
    expect(puts(calls)).toHaveLength(0);
  });

  it('saves trimmed values (empties included) for contact.info only', async () => {
    const { u, calls } = await open('تماس', { [key('contact.info')]: echo });
    const form = screen.getByRole('form', { name: 'اطلاعات تماس' });
    setVal(within(form).getByLabelText('اینستاگرام'), '  https://instagram.com/sakko ');
    setVal(within(form).getByLabelText('ایمیل'), 'info@sakuu.ir');
    setVal(within(form).getByLabelText('تلفن'), '+98 21 1234');
    await u.click(saveBtn(form));
    expect(await within(form).findByText('ذخیره شد')).toBeInTheDocument();
    expect(puts(calls).map((c) => c.path)).toEqual(['/api/admin/settings/contact.info']);
    expect(bodyOf(puts(calls)[0]).value).toMatchObject({
      address: 'تهران',
      instagram: 'https://instagram.com/sakko',
      email: 'info@sakuu.ir',
      phone: '+98 21 1234',
      telegram: '',
    });
  });

  it('renders script-looking values as inert input values', async () => {
    const data = settings();
    data['contact.info'].address = '<img src=x onerror=alert(1)>';
    await open('تماس', {}, data);
    expect(screen.getByLabelText('نشانی')).toHaveValue('<img src=x onerror=alert(1)>');
    expect(document.querySelector('img')).toBeNull();
  });
});

describe('app.versionPolicy', () => {
  it('accepts only integers >= 0', async () => {
    const { calls } = await open('برنامه');
    const form = screen.getByRole('form', { name: 'حداقل نسخهٔ برنامه' });
    for (const bad of ['1.5', '-1', 'abc', '']) {
      setVal(within(form).getByLabelText('حداقل شمارهٔ ساخت پشتیبانی‌شده'), bad);
      expect(within(form).getByText('شمارهٔ ساخت باید عدد صحیح و ناکمتر از صفر باشد')).toBeInTheDocument();
      expect(saveBtn(form)).toBeDisabled();
    }
    fireEvent.submit(form);
    expect(puts(calls)).toHaveLength(0);
  });

  it('sends {value:{minSupportedBuild}} for app.versionPolicy only', async () => {
    const { u, calls } = await open('برنامه', { [key('app.versionPolicy')]: echo });
    const form = screen.getByRole('form', { name: 'حداقل نسخهٔ برنامه' });
    setVal(within(form).getByLabelText('حداقل شمارهٔ ساخت پشتیبانی‌شده'), '۲۵');
    await u.click(saveBtn(form));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0].path).toBe('/api/admin/settings/app.versionPolicy');
    expect(bodyOf(puts(calls)[0])).toEqual({ value: { minSupportedBuild: 25 } });
  });

  it('a 403 on save shows the server message', async () => {
    const { u } = await open('برنامه', { [key('app.versionPolicy')]: () => json(403, { code: 'FORBIDDEN', message: 'اجازهٔ تغییر ندارید' }) });
    const form = screen.getByRole('form', { name: 'حداقل نسخهٔ برنامه' });
    setVal(within(form).getByLabelText('حداقل شمارهٔ ساخت پشتیبانی‌شده'), '11');
    await u.click(saveBtn(form));
    expect(await within(form).findByText('اجازهٔ تغییر ندارید')).toBeInTheDocument();
  });

  it('a save response that does not match the schema is an error, not a success', async () => {
    const { u } = await open('برنامه', { [key('app.versionPolicy')]: () => json(200, { key: 'app.versionPolicy', value: { minSupportedBuild: 'x' } }) });
    const form = screen.getByRole('form', { name: 'حداقل نسخهٔ برنامه' });
    setVal(within(form).getByLabelText('حداقل شمارهٔ ساخت پشتیبانی‌شده'), '11');
    await u.click(saveBtn(form));
    expect(await within(form).findByRole('alert')).toBeInTheDocument();
    expect(within(form).queryByText('ذخیره شد')).not.toBeInTheDocument();
  });
});
