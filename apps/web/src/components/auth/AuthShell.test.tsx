import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { AuthShell } from './AuthShell';

describe('AuthShell', () => {
  it('puts the back button at the start of the app bar, before the title (board 03)', () => {
    render(
      <MemoryRouter>
        <AuthShell title="ثبت‌نام" onBack={() => {}}>
          <p>محتوا</p>
        </AuthShell>
      </MemoryRouter>,
    );
    const back = screen.getByRole('button', { name: 'بازگشت' });
    const title = screen.getByRole('heading', { name: 'ثبت‌نام' });
    expect(back.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('uses the surface background for app-bar screens, white when tone="white" (board 03 status)', () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <AuthShell title="ثبت‌نام">x</AuthShell>
      </MemoryRouter>,
    );
    expect(container.firstElementChild).toHaveClass('bg-surface');
    rerender(
      <MemoryRouter>
        <AuthShell title="وضعیت ثبت‌نام" tone="white">
          x
        </AuthShell>
      </MemoryRouter>,
    );
    expect(container.firstElementChild).toHaveClass('bg-white');
  });
});
