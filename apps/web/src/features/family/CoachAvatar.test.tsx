import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { CoachRow, Initials } from './ui';

describe('coach avatars', () => {
  it('shows the public coach photo when a photo id is known', () => {
    const { container } = render(<Initials name="علی رضایی" photoFileId="f1" />);
    const img = container.querySelector('img')!;
    expect(img).toHaveAttribute('src', '/api/v1/public/files/f1');
    expect(img).toHaveAttribute('alt', '');
  });

  it('falls back to the initials when there is no photo or it fails to load', () => {
    const { container, rerender } = render(<Initials name="علی رضایی" />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('ع')).toBeInTheDocument();
    rerender(<Initials name="علی رضایی" photoFileId="f2" />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('ع')).toBeInTheDocument();
  });

  it('CoachRow passes the photo through', () => {
    const { container } = render(<MemoryRouter><CoachRow name="علی رضایی" photoFileId="f3" /></MemoryRouter>);
    expect(container.querySelector('img')).toHaveAttribute('src', '/api/v1/public/files/f3');
  });
});
