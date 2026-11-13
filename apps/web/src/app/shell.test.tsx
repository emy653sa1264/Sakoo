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
    expect(screen.getByRole('button', { name: 'باز کردن منو' })).toHaveAttribute('aria-expanded', 'true');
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
    expect(within(footer).getByRole('link', { name: '071-12345678' })).toHaveAttribute('href', 'tel:071-12345678');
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
