import { fireEvent, screen } from '@testing-library/react';
import { fakeAuth, mockFetch, renderPage } from '@/test/render';
import { StoredImage } from './ui';

afterEach(() => vi.unstubAllGlobals());

describe('StoredImage', () => {
  it('loads published images for anonymous visitors from the token-free public files route', () => {
    const fetch = mockFetch({});
    renderPage(<StoredImage fileId="f1" seed="دستکش" alt="دستکش بوکس" className="h-40" />, { auth: fakeAuth() });
    expect(screen.getByRole('img', { name: 'دستکش بوکس' })).toHaveAttribute('src', '/api/v1/public/files/f1');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('falls back to the tinted tile when the file is missing or private', () => {
    mockFetch({});
    renderPage(<StoredImage fileId="f2" seed="کمربند" alt="کمربند" />, { auth: fakeAuth() });
    fireEvent.error(screen.getByRole('img', { name: 'کمربند' }));
    expect(screen.queryByRole('img', { name: 'کمربند' })).not.toBeInTheDocument();
  });

  it('shows the tile when there is no image', () => {
    mockFetch({});
    renderPage(<StoredImage seed="کمربند" alt="کمربند" />, { auth: fakeAuth() });
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});
