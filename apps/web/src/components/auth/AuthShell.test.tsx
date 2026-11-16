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
});
