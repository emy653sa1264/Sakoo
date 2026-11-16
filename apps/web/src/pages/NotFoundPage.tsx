import { Link } from 'react-router';
import { SkillArc } from '@/components/brand/SkillArc';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-4">
      <div className="flex max-w-md flex-col items-center text-center">
        <SkillArc value={0} size={140} label="صفحه پیدا نشد" />
        <h1 className="mt-6 text-h2 text-ink">این صفحه وجود ندارد</h1>
        <p className="mt-2 text-ink-2">نشانی را بررسی کنید یا به صفحهٔ اصلی برگردید.</p>
        <Button asChild className="mt-6">
          <Link to="/">صفحهٔ اصلی</Link>
        </Button>
      </div>
    </div>
  );
}
