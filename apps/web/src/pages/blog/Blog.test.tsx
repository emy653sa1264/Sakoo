import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Markdown, readingMinutes } from '@/features/commerce/markdown';
import { mockFetch, renderPage } from '@/test/render';
import BlogPage from './BlogPage';
import PostPage from './PostPage';

const post = {
  id: 'b1',
  title: 'گرم‌کردن درست قبل از تمرین کشش',
  slug: 'warm-up',
  excerpt: 'پنج حرکت ساده برای پیشگیری از آسیب.',
  category: 'سلامت',
  tags: ['کشش'],
  publishedAt: '2026-11-09T08:00:00.000Z',
};

afterEach(() => vi.unstubAllGlobals());

describe('Markdown', () => {
  it('renders headings, lists and bold text without injecting HTML', () => {
    const { container } = render(<Markdown source={'## مقدمه\n\nمتن **مهم** اینجا.\n\n- اول\n- دوم\n\n<script>alert(1)</script>'} />);
    expect(screen.getByRole('heading', { level: 2, name: 'مقدمه' })).toBeInTheDocument();
    expect(screen.getByText('مهم').tagName).toBe('STRONG');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText('<script>alert(1)</script>')).toBeInTheDocument();
  });

  it('estimates reading time', () => {
    expect(readingMinutes('کلمه '.repeat(400))).toBe(2);
    expect(readingMinutes('')).toBe(1);
  });
});

describe('BlogPage', () => {
  it('lists posts and filters by category', async () => {
    const fetch = mockFetch({
      'GET /blog/posts': (_b, u) => ({
        items: u.searchParams.get('category') === 'آموزش' ? [] : [post],
        total: 1,
        page: 1,
        limit: 12,
        categories: ['آموزش', 'سلامت'],
      }),
    });
    renderPage(<BlogPage />, { path: '/blog' });
    const link = await screen.findByRole('link', { name: /گرم‌کردن درست/ });
    expect(link).toHaveAttribute('href', '/blog/warm-up');
    expect(screen.getByText(/۱۸ آبان ۱۴۰۵/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'آموزش' }));
    expect(await screen.findByText('مطلبی پیدا نشد')).toBeInTheDocument();
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).includes('category='))).toBe(true));
  });
});

describe('PostPage', () => {
  it('renders the article', async () => {
    mockFetch({ 'GET /blog/posts/warm-up': () => ({ ...post, body: '## چرا گرم کنیم؟\n\nبدن سرد آسیب‌پذیر است.' }) });
    renderPage(<PostPage />, { path: '/blog/warm-up', pattern: '/blog/:slug' });
    expect(await screen.findByRole('heading', { level: 1, name: post.title })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'چرا گرم کنیم؟' })).toBeInTheDocument();
    expect(screen.getByText('سلامت')).toBeInTheDocument();
  });

  it('shows not-found for an unknown slug', async () => {
    mockFetch({});
    renderPage(<PostPage />, { path: '/blog/nope', pattern: '/blog/:slug' });
    expect(await screen.findByText('این مطلب پیدا نشد')).toBeInTheDocument();
  });
});
