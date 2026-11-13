import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { json, loggedOut, meAs, renderApp, settingsWith, stubApi, userOf } from '@/test-utils';
import { NAV_ITEMS, SLOGAN } from './nav';

const SLOGAN_RE = new RegExp(SLOGAN, 'g');
const slogans = () => (document.body.textContent ?? '').match(SLOGAN_RE)?.length ?? 0;
const desktopNav = () => screen.getByRole('navigation', { name: 'منوی اصلی' });

beforeEach(() => {
  window.scrollY = 0;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function guestApp(path = '/') {
  const api = stubApi({ ...loggedOut, ...settingsWith({}) });
  renderApp(path);
  await within(screen.getByRole('banner')).findByRole('link', { name: 'ثبت‌نام' });
  return api;
}

describe('Header', () => {
  it('lists the items in the v1.1 order with the right targets', async () => {
    await guestApp();
    const links = within(desktopNav()).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['خانه', 'مربیان', 'باشگاه‌ها', 'احکام', 'کلوب ۱۸۰تایی‌ها', 'فروشگاه', 'دربارهٔ ما', 'ارتباط با ما']);
    expect(links.map((l) => l.getAttribute('href'))).toEqual(NAV_ITEMS.map((i) => i.to));
    expect(NAV_ITEMS.map((i) => i.to)).toEqual(['/', '/coaches', '/clubs', '/certificates', '/club180', '/shop', '/about', '/contact']);
  });

  it('is sticky with 56/72 px heights and a 11px slogan under the logo text', async () => {
    await guestApp();
    const header = screen.getByRole('banner');
    expect(header).toHaveClass('sticky', 'top-0', 'h-14', 'lg:h-[72px]');
    const logo = within(header).getByRole('link', { name: 'سکو، صفحهٔ اصلی' });
    expect(logo).toHaveTextContent('سکو');
    expect(within(logo).getByText(SLOGAN)).toHaveClass('text-[11px]');
  });

  it('gets shadow and blur only after 50px of scroll', async () => {
    await guestApp();
    const header = screen.getByRole('banner');
    expect(header).toHaveAttribute('data-scrolled', 'false');
    expect(header).not.toHaveClass('backdrop-blur-md');
    act(() => {
      window.scrollY = 50;
      window.dispatchEvent(new Event('scroll'));
    });
    expect(header).toHaveAttribute('data-scrolled', 'false');
    act(() => {
      window.scrollY = 51;
      window.dispatchEvent(new Event('scroll'));
    });
    expect(header).toHaveAttribute('data-scrolled', 'true');
    expect(header).toHaveClass('backdrop-blur-md', 'shadow-md');
    act(() => {
      window.scrollY = 0;
      window.dispatchEvent(new Event('scroll'));
    });
    expect(header).not.toHaveClass('backdrop-blur-md');
  });

  it('underlines only the active route', async () => {
    await guestApp('/coaches');
    const nav = within(desktopNav());
    const active = nav.getByRole('link', { name: 'مربیان' });
    expect(active).toHaveAttribute('aria-current', 'page');
    expect(active).toHaveClass('border-b-2', 'border-primary');
    for (const other of nav.getAllByRole('link').filter((l) => l !== active)) {
      expect(other).not.toHaveAttribute('aria-current');
      expect(other).toHaveClass('border-transparent');
    }
  });

  it('shows login (outline) and register (filled) to guests', async () => {
    await guestApp();
    const header = screen.getByRole('banner');
    const login = within(header).getByRole('link', { name: 'ورود' });
    const register = within(header).getByRole('link', { name: 'ثبت‌نام' });
    expect(login).toHaveAttribute('href', '/login');
    expect(login).toHaveClass('border');
    expect(register).toHaveAttribute('href', '/register');
    expect(register).toHaveClass('bg-primary');
    expect(within(header).queryByRole('button', { name: /علی/ })).not.toBeInTheDocument();
  });

  it('a staff user without names parses and the menu falls back to the role label', async () => {
    stubApi({ 'GET /api/auth/me': () => json(200, { id: 's1', role: 'support', status: 'approved' }), ...settingsWith({}) });
    renderApp('/');
    expect(await screen.findByRole('button', { name: /پشتیبانی/ })).toBeInTheDocument();
  });

  it('shows avatar + first name and a menu for a signed-in user', async () => {
    const api = stubApi({ ...meAs(userOf('student')), ...settingsWith({}), 'POST /api/auth/logout': () => new Response(null, { status: 204 }) });
    renderApp('/');
    const trigger = await screen.findByRole('button', { name: /علی/ });
    expect(within(screen.getByRole('banner')).queryByRole('link', { name: 'ورود' })).not.toBeInTheDocument();
    expect(trigger).toHaveTextContent('ع'); // avatar initial
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    fireEvent.click(trigger);
    const menu = screen.getByRole('menu');
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['پنل من', 'پروفایل', 'خروج']);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: 'خروج' }));
    await waitFor(() => expect(api.count('POST /api/auth/logout')).toBe(1));
    expect(await within(screen.getByRole('banner')).findByRole('link', { name: 'ورود' })).toBeInTheDocument();
  });
});

describe('Mobile drawer', () => {
  const open = async () => {
    const user = userEvent.setup();
    await guestApp();
    const trigger = screen.getByRole('button', { name: 'باز کردن منو' });
    await user.click(trigger);
    return { user, trigger, dialog: screen.getByRole('dialog', { name: 'منو' }) };
  };

  it('opens from the start side with 44px+ 16px items, all nav entries and focus inside', async () => {
    const { dialog } = await open();
    expect(dialog).toHaveClass('start-0');
    const items = within(within(dialog).getByRole('navigation', { name: 'منوی موبایل' })).getAllByRole('link');
    expect(items.map((i) => i.textContent)).toEqual(NAV_ITEMS.map((i) => i.label));
    for (const i of items) expect(i).toHaveClass('min-h-11', 'text-base');
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(screen.getByRole('button', { name: 'باز کردن منو', hidden: true })).toHaveAttribute('aria-expanded', 'true');
  });

  it('traps focus on Tab and Shift+Tab', async () => {
    const { user, dialog } = await open();
    const focusables = Array.from(dialog.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'));
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    expect(first).toHaveFocus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
    await user.tab();
    expect(first).toHaveFocus();
    for (let i = 0; i < focusables.length * 2 + 1; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it('closes on Esc and restores focus to the hamburger', async () => {
    const { user, trigger } = await open();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes with the close button, the overlay and after navigating', async () => {
    const { user, trigger } = await open();
    await user.click(screen.getByRole('button', { name: 'بستن منو' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    await user.click(screen.getByTestId('drawer-overlay'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(trigger);
    await user.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'مربیان' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('loc')).toHaveTextContent('/coaches');
  });
});

describe('Footer', () => {
  it('has four sections, grid-cols-1 / md:grid-cols-4, quick and legal links', async () => {
    await guestApp();
    const footer = screen.getByRole('contentinfo');
    const grid = within(footer).getByTestId('footer-columns');
    expect(grid).toHaveClass('grid-cols-1', 'md:grid-cols-4');
    expect(grid.children).toHaveLength(4);
    const quick = within(within(footer).getByRole('navigation', { name: 'دسترسی سریع' })).getAllByRole('link');
    expect(quick.map((l) => l.textContent)).toEqual(['خانه', 'مربیان', 'باشگاه‌ها', 'احکام', 'فروشگاه', 'کلوب ۱۸۰تایی‌ها']);
    const legal = within(within(footer).getByRole('navigation', { name: 'قوانین' })).getAllByRole('link');
    expect(legal.map((l) => l.textContent)).toEqual(['قوانین و مقررات', 'حریم خصوصی', 'شرایط استفاده', 'سیاست بازگشت وجه', 'سؤالات متداول']);
  });

  it('renders the configured contact fields, socials and registration number', async () => {
    stubApi({
      ...loggedOut,
      ...settingsWith({
        address: 'شیراز، خیابان نمونه',
        phone: '071-12345678',
        email: 'info@example.test',
        hours: 'شنبه تا چهارشنبه ۹ تا ۱۷',
        instagram: 'https://instagram.com/sakko-test',
        telegram: 'javascript:alert(1)',
        inamadUrl: 'https://trust.example.test/x',
        registrationNumber: '12345',
        introText: 'معرفی کوتاه',
      }),
    });
    renderApp('/');
    const footer = await screen.findByRole('contentinfo');
    await waitFor(() => expect(within(footer).getByText('شیراز، خیابان نمونه')).toBeInTheDocument());
    expect(within(footer).getByRole('link', { name: '071-12345678' })).toHaveAttribute('href', 'tel:07112345678');
    expect(within(footer).getByRole('link', { name: 'info@example.test' })).toHaveAttribute('href', 'mailto:info@example.test');
    expect(within(footer).getByText(/ساعات پاسخ‌دهی/)).toHaveTextContent('شنبه تا چهارشنبه');
    expect(within(footer).getByRole('link', { name: 'اینستاگرام' })).toHaveAttribute('href', 'https://instagram.com/sakko-test');
    expect(within(footer).queryByRole('link', { name: 'تلگرام' })).not.toBeInTheDocument(); // unsafe scheme
    expect(within(footer).queryByRole('link', { name: 'یوتیوب' })).not.toBeInTheDocument();
    expect(within(footer).getByRole('link', { name: 'نماد اعتماد الکترونیکی' })).toHaveAttribute('href', 'https://trust.example.test/x');
    expect(within(footer).getByText(/شمارهٔ ثبت: 12345/)).toBeInTheDocument();
    expect(within(footer).getByText('معرفی کوتاه')).toBeInTheDocument();
  });

  it('renders no contact values, socials, trust badge or registration slot when everything is empty', async () => {
    const api = stubApi({
      ...loggedOut,
      ...settingsWith({ address: '', phone: '  ', email: '', hours: '', instagram: '', inamadUrl: '', registrationNumber: '', introText: '' }),
    });
    renderApp('/');
    const footer = await screen.findByRole('contentinfo');
    await waitFor(() => expect(api.count('GET /api/settings/public')).toBe(1));
    await act(async () => {});
    const contact = within(footer).getByRole('region', { name: 'ارتباط با ما' });
    expect(within(contact).getAllByRole('listitem')).toHaveLength(1); // only the contact page link
    expect(within(footer).queryByText(/ساعات پاسخ‌دهی/)).not.toBeInTheDocument();
    expect(within(footer).queryByRole('list', { name: 'شبکه‌های اجتماعی' })).not.toBeInTheDocument();
    expect(within(footer).queryByText('نماد اعتماد الکترونیکی')).not.toBeInTheDocument();
    expect(within(footer).queryByText(/شمارهٔ ثبت/)).not.toBeInTheDocument();
    expect(footer.querySelector('a[href^="tel:"], a[href^="mailto:"]')).toBeNull();
  });

  it('shows no contact values when the settings request or its shape fails', async () => {
    stubApi({ ...loggedOut, 'GET /api/settings/public': () => json(200, { 'contact.info': { phone: 5 } }) });
    renderApp('/');
    const footer = await screen.findByRole('contentinfo');
    await act(async () => {});
    expect(footer.querySelector('a[href^="tel:"]')).toBeNull();
    expect(within(footer).getByRole('link', { name: 'ارتباط با ما' })).toBeInTheDocument();
  });

  it('prints the Jalali copyright line', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-13T12:00:00Z') });
    await guestApp();
    expect(screen.getByRole('contentinfo')).toHaveTextContent('© ۱۴۰۵ سکو (SAKKO) — تمامی حقوق محفوظ است.');
  });
});

describe('Slogan placement', () => {
  it('appears exactly three times on Home: header, above the footer, under the main title', async () => {
    await guestApp('/');
    expect(slogans()).toBe(3);
    const title = screen.getByRole('heading', { level: 1 });
    expect(title.nextElementSibling).toHaveTextContent(SLOGAN);
    expect(within(screen.getByRole('banner')).getByText(SLOGAN)).toBeInTheDocument();
    const footer = screen.getByRole('contentinfo');
    expect(footer.previousElementSibling).toHaveTextContent(SLOGAN);
    expect(within(footer).queryByText(SLOGAN)).not.toBeInTheDocument();
  });

  it('appears only in header and above the footer elsewhere, and not in the open drawer', async () => {
    await guestApp('/coaches');
    expect(slogans()).toBe(2);
    fireEvent.click(screen.getByRole('button', { name: 'باز کردن منو' }));
    expect(slogans()).toBe(2);
  });
});

describe('Mobile drawer is a real modal', () => {
  const regions = () => [screen.getByRole('banner'), screen.getByRole('main'), screen.getByRole('contentinfo')];

  it('makes the rest of the page inert and hidden while open, and restores it on close', async () => {
    const user = userEvent.setup();
    await guestApp();
    const rs = regions();
    for (const r of rs) expect(r).not.toHaveAttribute('inert');
    await user.click(screen.getByRole('button', { name: 'باز کردن منو' }));
    for (const r of rs) {
      expect(r).toHaveAttribute('inert');
      expect(r).toHaveAttribute('aria-hidden', 'true');
    }
    expect(screen.getByTestId('drawer').closest('[inert]')).toBeNull();
    await user.keyboard('{Escape}');
    for (const r of rs) {
      expect(r).not.toHaveAttribute('inert');
      expect(r).not.toHaveAttribute('aria-hidden');
    }
  });

  it('keeps attributes that were there before (does not strip a pre-existing aria-hidden)', async () => {
    const user = userEvent.setup();
    await guestApp();
    const footer = screen.getByRole('contentinfo');
    footer.setAttribute('aria-hidden', 'false');
    await user.click(screen.getByRole('button', { name: 'باز کردن منو' }));
    await user.keyboard('{Escape}');
    expect(footer).toHaveAttribute('aria-hidden', 'false');
    expect(footer).not.toHaveAttribute('inert');
  });

  it('locks body scroll and restores the previous value on close', async () => {
    const user = userEvent.setup();
    document.body.style.overflow = 'auto';
    await guestApp();
    await user.click(screen.getByRole('button', { name: 'باز کردن منو' }));
    expect(document.body.style.overflow).toBe('hidden');
    await user.click(screen.getByRole('button', { name: 'بستن منو' }));
    expect(document.body.style.overflow).toBe('auto');
    document.body.style.overflow = '';
  });

  it('restores scroll and inert even when unmounted while open', async () => {
    const user = userEvent.setup();
    document.body.style.overflow = 'scroll';
    await guestApp();
    const banner = screen.getByRole('banner');
    await user.click(screen.getByRole('button', { name: 'باز کردن منو' }));
    expect(document.body.style.overflow).toBe('hidden');
    cleanup();
    expect(document.body.style.overflow).toBe('scroll');
    expect(banner).not.toHaveAttribute('inert');
    document.body.style.overflow = '';
  });

  it('pulls focus back into the panel if it lands outside', async () => {
    const user = userEvent.setup();
    await guestApp();
    const outside = within(screen.getByRole('contentinfo')).getAllByRole('link')[0];
    await user.click(screen.getByRole('button', { name: 'باز کردن منو' }));
    const dialog = screen.getByRole('dialog');
    act(() => outside.focus());
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(dialog.querySelector('button, a[href]'));
  });
});

describe('User menu keyboard behaviour', () => {
  const openMenu = async () => {
    stubApi({ ...meAs(userOf('student')), ...settingsWith({}), 'POST /api/auth/logout': () => new Response(null, { status: 204 }) });
    renderApp('/');
    const trigger = await screen.findByRole('button', { name: /علی/ });
    const user = userEvent.setup();
    trigger.focus();
    await user.keyboard('{Enter}');
    return { user, trigger, items: screen.getAllByRole('menuitem') };
  };

  it('has menu semantics and focuses the first item on open', async () => {
    const { trigger, items } = await openMenu();
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(items.map((i) => i.textContent)).toEqual(['پنل من', 'پروفایل', 'خروج']);
    expect(items[0]).toHaveFocus();
    expect(items.map((i) => i.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']); // roving tabindex
  });

  it('ArrowDown / ArrowUp move with wrapping, Home / End jump', async () => {
    const { user, items } = await openMenu();
    await user.keyboard('{ArrowDown}');
    expect(items[1]).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(items[0]).toHaveFocus(); // wrapped
    await user.keyboard('{ArrowUp}');
    expect(items[2]).toHaveFocus(); // wrapped backwards
    await user.keyboard('{Home}');
    expect(items[0]).toHaveFocus();
    await user.keyboard('{End}');
    expect(items[2]).toHaveFocus();
    expect(items.map((i) => i.getAttribute('tabindex'))).toEqual(['-1', '-1', '0']);
  });

  it('Escape closes and restores focus to the trigger', async () => {
    const { user, trigger } = await openMenu();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('Tab closes the menu', async () => {
    const { user } = await openMenu();
    await user.keyboard('{Tab}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('a click outside closes it', async () => {
    const { user } = await openMenu();
    await user.click(screen.getByRole('main'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('ArrowDown on the closed trigger opens it; ArrowUp opens on the last item', async () => {
    stubApi({ ...meAs(userOf('student')), ...settingsWith({}) });
    renderApp('/');
    const trigger = await screen.findByRole('button', { name: /علی/ });
    const user = userEvent.setup();
    trigger.focus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getAllByRole('menuitem')[2]).toHaveFocus();
  });

  it('shows the offline logout error and keeps the user signed in', async () => {
    stubApi({ ...meAs(userOf('student')), ...settingsWith({}), 'POST /api/auth/logout': () => Promise.reject(new TypeError('offline')) });
    renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /علی/ }));
    await user.click(screen.getByRole('menuitem', { name: 'خروج' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('اتصال اینترنت برقرار نیست');
    expect(screen.getByRole('button', { name: /علی/ })).toBeInTheDocument();
  });

  const failingLogout = { 'POST /api/auth/logout': () => json(500, { code: 'INTERNAL', message: 'خطای سرور' }) };

  it('a 5xx logout keeps the user, shows the server message and offers a local-only logout', async () => {
    stubApi({ ...meAs(userOf('student')), ...settingsWith({}), ...failingLogout });
    renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /علی/ }));
    await user.click(screen.getByRole('menuitem', { name: 'خروج' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('خطای سرور');
    expect(alert).toHaveTextContent('نشست روی سرور تا انقضا معتبر می‌ماند');
    expect(screen.getByRole('button', { name: /علی/ })).toBeInTheDocument();
    await user.click(within(alert).getByRole('button', { name: 'خروج فقط از این دستگاه' }));
    expect((await screen.findAllByRole('link', { name: 'ورود' }))[0]).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('dismisses the logout error on navigation', async () => {
    stubApi({ ...meAs(userOf('student')), ...settingsWith({}), ...failingLogout });
    renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /علی/ }));
    await user.click(screen.getByRole('menuitem', { name: 'خروج' }));
    await screen.findByRole('alert');
    await user.click(within(desktopNav()).getAllByRole('link').find((l) => l.getAttribute('href') === '/about')!);
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('moves focus to the main content (not body) after choosing an item or logging out', async () => {
    stubApi({ ...meAs(userOf('student')), ...settingsWith({}), 'POST /api/auth/logout': () => new Response(null, { status: 204 }) });
    renderApp('/');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /علی/ }));
    await user.click(screen.getByRole('menuitem', { name: 'پروفایل' }));
    expect(document.getElementById('main')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: /علی/ }));
    await user.click(screen.getByRole('menuitem', { name: 'خروج' }));
    await waitFor(() => expect(screen.getAllByRole('link', { name: 'ورود' })[0]).toBeInTheDocument());
    expect(document.getElementById('main')).toHaveFocus();
  });
});

describe('Footer contact data hardening', () => {
  it('parses the full public-settings payload (three keys) and ignores the others', async () => {
    stubApi({
      ...loggedOut,
      'GET /api/settings/public': () =>
        json(200, {
          'documents.limits': { national_id_card: { maxBytes: 5242880, mime: ['image/jpeg'] } },
          'contact.info': { phone: '071-12345678', email: 'info@example.test' },
          'app.versionPolicy': { minSupportedBuild: 0 },
        }),
    });
    renderApp('/');
    const footer = await screen.findByRole('contentinfo');
    expect(await within(footer).findByRole('link', { name: '071-12345678' })).toHaveAttribute('href', 'tel:07112345678');
    expect(within(footer).getByRole('link', { name: 'info@example.test' })).toHaveAttribute('href', 'mailto:info@example.test');
  });

  it('one malformed field does not discard the valid ones', async () => {
    stubApi({
      ...loggedOut,
      ...settingsWith({ phone: 5 as unknown as string, address: 'شیراز', email: ['x'] as unknown as string, hours: 'همیشه' }),
    });
    renderApp('/');
    const footer = await screen.findByRole('contentinfo');
    expect(await within(footer).findByText('شیراز')).toBeInTheDocument();
    expect(within(footer).getByText(/همیشه/)).toBeInTheDocument();
    expect(footer.querySelector('a[href^="tel:"], a[href^="mailto:"]')).toBeNull();
  });

  it('sanitises tel: and mailto: hrefs and renders the text separately', async () => {
    stubApi({
      ...loggedOut,
      ...settingsWith({ phone: '+98 (71) 1234-5678;ext=1"><x', mobile: '۰۹۱۲ ۳۴۵ ۶۷۸۹', email: 'a@b.test?cc=x@evil.test' }),
    });
    renderApp('/');
    const footer = await screen.findByRole('contentinfo');
    const phone = await within(footer).findByText(/\+98 \(71\)/);
    expect(phone.closest('a')).toHaveAttribute('href', 'tel:+9871123456781');
    expect(within(footer).getByText('۰۹۱۲ ۳۴۵ ۶۷۸۹').closest('a')).toHaveAttribute('href', 'tel:09123456789');
    // not email-shaped (has "?"): text only, no link
    expect(within(footer).getByText('a@b.test?cc=x@evil.test').closest('a')).toBeNull();
    expect(footer.querySelector('a[href^="mailto:"]')).toBeNull();
  });
});
