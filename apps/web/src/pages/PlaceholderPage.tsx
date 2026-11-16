import { Hammer } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';

/** Stand-in for screens built in later phases. Replace the route element when the real page lands. */
export function PlaceholderPage({ title, inPublic = false }: { title: string; inPublic?: boolean }) {
  return (
    <div className={inPublic ? 'mx-auto max-w-[1200px] px-4 py-12 sm:px-6' : ''}>
      <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">{title}</h1>
      <EmptyState
        className="mt-6 bg-white"
        icon={Hammer}
        title="این بخش به‌زودی آماده می‌شود"
        description="ساخت این صفحه در فازهای بعدی انجام می‌شود."
        action={
          <Button asChild variant="outline">
            <Link to="/">بازگشت به صفحهٔ اصلی</Link>
          </Button>
        }
      />
    </div>
  );
}
