import { screen, within } from '@testing-library/react';
import { mockFetch, renderPage } from '@/test/render';
import { LandingPage } from './LandingPage';

describe('LandingPage', () => {
  it('renders every board-02 section in order', () => {
    renderPage(<LandingPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'تمرین، حضور و پیشرفت همه در یک سِکو' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'یک پلتفرم، پنج نقش',
      'سِکو چطور کار می‌کند؟',
      'کلوب حرفه‌ای‌ها',
      'فروشگاه سِکو',
      'تازه‌های بلاگ',
      'اولین قدم را همین امروز بردارید',
    ]);
  });

  it('points the hero CTAs at registration and professional clubs', () => {
    renderPage(<LandingPage />);
    const hero = screen.getByRole('region', { name: 'تمرین، حضور و پیشرفت همه در یک سِکو' });
    expect(within(hero).getByRole('link', { name: 'ثبت‌نام رایگان' })).toHaveAttribute('href', '/register');
    expect(within(hero).getByRole('link', { name: 'مشاهدهٔ کلوب‌های حرفه‌ای' })).toHaveAttribute('href', '/professional-clubs');
  });

  it('links each role card to the wizard with that role preselected', () => {
    renderPage(<LandingPage />);
    const roles = screen.getByRole('region', { name: 'یک پلتفرم، پنج نقش' });
    expect(within(roles).getByRole('link', { name: /^مربی/ })).toHaveAttribute('href', '/register?role=coach');
    expect(within(roles).getByRole('link', { name: /^اشخاص حقوقی/ })).toHaveAttribute('href', '/register?role=legal_entity');
  });

  it('club-180 card follows board 02: label above value, join button first', () => {
    renderPage(<LandingPage />);
    const clubs = screen.getByRole('region', { name: 'کلوب حرفه‌ای‌ها' });
    const term = within(clubs).getByText('حق عضویت');
    const value = term.nextElementSibling;
    expect(value?.tagName).toBe('DD');
    const join = within(clubs).getByRole('link', { name: 'عضویت در کلوب' });
    const terms = within(clubs).getByRole('link', { name: 'شرایط ضبط ویدیو' });
    expect(join.compareDocumentPosition(terms) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('has the final call to action with register and login', () => {
    renderPage(<LandingPage />);
    const cta = screen.getByRole('region', { name: 'اولین قدم را همین امروز بردارید' });
    expect(within(cta).getByRole('link', { name: 'ثبت‌نام در سکو' })).toHaveAttribute('href', '/register');
    expect(within(cta).getByRole('link', { name: 'ورود' })).toHaveAttribute('href', '/login');
  });

  it('shows live products and posts with public images once the shop and blog have content', async () => {
    mockFetch({
      'GET /shop/products': () => ({
        items: [{ id: 'p1', title: 'دستکش بوکس حرفه‌ای', slug: 'gloves', description: '', price: 950000, category: 'تجهیزات', imageFileIds: ['img1'], inStock: true }],
        total: 1,
        page: 1,
        limit: 4,
        categories: [],
      }),
      'GET /blog/posts': () => ({
        items: [{ id: 'b1', title: 'تغذیه پیش از مسابقه', slug: 'nutrition', excerpt: '', coverFileId: 'cov1', category: 'سلامت', tags: [], publishedAt: '2026-11-10T08:00:00.000Z' }],
        total: 1,
        page: 1,
        limit: 3,
        categories: [],
      }),
    });
    renderPage(<LandingPage />);
    const shop = screen.getByRole('region', { name: 'فروشگاه سِکو' });
    expect(await within(shop).findByText('دستکش بوکس حرفه‌ای')).toBeInTheDocument();
    expect(within(shop).getByRole('img', { name: 'دستکش بوکس حرفه‌ای' })).toHaveAttribute('src', '/api/v1/public/files/img1');
    expect(within(shop).getByRole('link', { name: 'افزودن دستکش بوکس حرفه‌ای به سبد' })).toHaveAttribute('href', '/shop/gloves');
    const blog = screen.getByRole('region', { name: 'تازه‌های بلاگ' });
    expect(await within(blog).findByRole('link', { name: /تغذیه پیش از مسابقه/ })).toHaveAttribute('href', '/blog/nutrition');
    expect(within(blog).getByRole('img', { name: 'تغذیه پیش از مسابقه' })).toHaveAttribute('src', '/api/v1/public/files/cov1');
  });
});
