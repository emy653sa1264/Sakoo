import { render, screen } from '@testing-library/react';
import { ClipboardList } from 'lucide-react';
import { EmptyState } from './EmptyState';
import { StatCard } from './StatCard';

describe('EmptyState / StatCard', () => {
  it('EmptyState renders title, description and action', () => {
    render(
      <EmptyState
        icon={ClipboardList}
        title="هنوز برنامهٔ تمرینی ندارید"
        description="از قالب‌ها شروع کنید."
        action={<button>ساخت</button>}
      />,
    );
    expect(screen.getByRole('heading', { name: 'هنوز برنامهٔ تمرینی ندارید' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ساخت' })).toBeInTheDocument();
  });
  it('StatCard renders persian value', () => {
    render(<StatCard icon={ClipboardList} label="شاگردان فعال" value={128} unit="نفر" delta={12} />);
    expect(screen.getByText('۱۲۸')).toBeInTheDocument();
    expect(screen.getByText('شاگردان فعال')).toBeInTheDocument();
  });
});
