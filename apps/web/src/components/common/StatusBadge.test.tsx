import { render, screen } from '@testing-library/react';
import { StatusBadge, type BadgeStatus } from './StatusBadge';

const cases: [BadgeStatus, string][] = [
  ['pending', 'در انتظار بررسی'],
  ['approved', 'تأیید شد'],
  ['rejected', 'رد شد'],
  ['correction_required', 'نیاز به اصلاح'],
  ['certificate_issued', 'گواهی صادر شد'],
  ['not_registered', 'ثبت‌نام نشده'],
  ['registered', 'ثبت‌نام شده'],
  ['payment_pending', 'در انتظار پرداخت'],
  ['payment_completed', 'پرداخت شد'],
  ['video_pending', 'در انتظار ویدئو'],
  ['under_review', 'در حال بررسی'],
];

describe('StatusBadge', () => {
  it.each(cases)('%s → icon + «%s»', (status, text) => {
    const { container } = render(<StatusBadge status={status} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container.firstElementChild).toHaveAttribute('data-status', status);
  });
});
