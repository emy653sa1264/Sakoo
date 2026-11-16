import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderPage } from '@/test/render';
import AboutPage from './AboutPage';
import FaqPage from './FaqPage';
import PrivacyPage from './PrivacyPage';
import TermsPage from './TermsPage';

describe('content pages', () => {
  it('terms: every section is listed in the contents and linked', () => {
    renderPage(<TermsPage />, { path: '/terms' });
    expect(screen.getByRole('heading', { level: 1, name: 'قوانین سایت' })).toBeInTheDocument();
    const toc = screen.getByRole('navigation', { name: 'فهرست مطالب' });
    const links = toc.querySelectorAll('a[href^="#"]');
    expect(links.length).toBeGreaterThanOrEqual(8);
    for (const a of links) expect(document.getElementById(a.getAttribute('href')!.slice(1))).not.toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: /کیف پول و پرداخت‌ها/ })).toBeInTheDocument();
    expect(screen.getByText(/حداقل مبلغ شارژ ۱۰٬۰۰۰ تومان/)).toBeInTheDocument();
  });

  it('privacy: names what is collected, who sees it and the processors', () => {
    renderPage(<PrivacyPage />, { path: '/privacy' });
    expect(screen.getByRole('heading', { level: 1, name: 'حریم خصوصی' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /چه کسی اطلاعات شما را می‌بیند/ })).toBeInTheDocument();
    expect(screen.getByText(/زیبال/)).toBeInTheDocument();
    expect(screen.getByText(/کاوه‌نگار/)).toBeInTheDocument();
  });

  it('faq: questions are grouped and open to show the answer', async () => {
    renderPage(<FaqPage />, { path: '/faq' });
    expect(screen.getByRole('heading', { level: 1, name: 'سؤالات متداول' })).toBeInTheDocument();
    for (const g of ['حساب و ثبت‌نام', 'مربیان و هنرجویان', 'کیف پول و پرداخت', 'کلوب‌های حرفه‌ای و گواهی']) {
      expect(screen.getByRole('heading', { level: 2, name: g })).toBeInTheDocument();
    }
    const q = screen.getByText('کیف پول را چطور شارژ کنم؟');
    const details = q.closest('details')!;
    expect(details.open).toBe(false);
    await userEvent.click(q);
    expect(details.open).toBe(true);
  });

  it('about: explains who SEKO is for and links to register', () => {
    renderPage(<AboutPage />, { path: '/about' });
    expect(screen.getByRole('heading', { level: 1, name: 'سِکو؛ جایی که پیشرفت دیده می‌شود' })).toBeInTheDocument();
    for (const who of ['مربیان', 'هنرجویان', 'والدین']) expect(screen.getByRole('heading', { level: 3, name: who })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ثبت‌نام در سِکو' })).toHaveAttribute('href', '/register');
  });
});
