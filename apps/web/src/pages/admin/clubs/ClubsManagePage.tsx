import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Star } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { clubKeys, updateClub, useAdminClubs } from '@/features/clubs/api';
import type { AdminProClub } from '@/features/clubs/types';
import { faInt, faMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Switch } from '../commerce/ImagesField';
import { AdminCard, errText, tableCls } from '../commerce/parts';
import { ClubsAdminTabs } from './ClubsAdminTabs';

export const MANAGE_PATH = '/admin/clubs/manage';

export function PublishedBadge({ published }: { published: boolean }) {
  return (
    <span className={cn('inline-flex h-6 items-center rounded-pill px-2.5 text-xs font-bold whitespace-nowrap', published ? 'bg-success-50 text-success' : 'bg-surface text-ink-2')}>
      {published ? 'منتشرشده' : 'پیش‌نویس'}
    </span>
  );
}

/** After any club write: the admin list and every public club query (`/professional-clubs`, club pages). */
export function invalidateClubs(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: clubKeys.adminClubs });
  qc.invalidateQueries({ queryKey: clubKeys.list });
}

/** `/admin/clubs/manage` — every professional club, drafts included; add, edit, publish/unpublish. */
export default function ClubsManagePage() {
  const qc = useQueryClient();
  const q = useAdminClubs();
  const toggle = useMutation({
    mutationFn: (c: AdminProClub) => updateClub(c.id, { published: !c.published }),
    onSuccess: (c) => {
      invalidateClubs(qc);
      toast.success(c.published ? `«${c.title}» منتشر شد.` : `«${c.title}» به پیش‌نویس برگشت.`);
    },
    onError: (e) => toast.error(errText(e)),
  });

  return (
    <div className="space-y-5 lg:space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">مدیریت کلوب‌ها</h1>
          <p className="mt-1 text-sm text-ink-2">کلوب‌های حرفه‌ای را بسازید، ویرایش کنید و منتشر کنید؛ پیش‌نویس‌ها در سایت دیده نمی‌شوند.</p>
        </div>
        <Button asChild>
          <Link to={`${MANAGE_PATH}/new`}>
            <Plus aria-hidden="true" />
            افزودن کلوب
          </Link>
        </Button>
      </header>
      <ClubsAdminTabs />

      <AdminCard>
        {q.isLoading ? (
          <div className="space-y-3 p-4">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-14 rounded-card" />
            ))}
          </div>
        ) : q.error ? (
          <p role="alert" className="p-5 text-sm text-danger">
            {errText(q.error)}
          </p>
        ) : !q.data?.length ? (
          <EmptyState className="m-4" icon={Star} title="هنوز کلوبی ساخته نشده" description="با «افزودن کلوب» اولین کلوب حرفه‌ای را بسازید." />
        ) : (
          <table className={tableCls}>
            <thead className="bg-surface">
              <tr>
                <th>کلوب</th>
                <th>سطح</th>
                <th>حق عضویت</th>
                <th>مهلت داوری</th>
                <th>وضعیت</th>
                <th>انتشار</th>
                <th>
                  <span className="sr-only">اقدام</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {q.data.map((c) => (
                <tr key={c.id}>
                  <td className="max-md:w-full">
                    <Link to={`${MANAGE_PATH}/${c.id}`} className="font-bold text-ink hover:text-primary">
                      {c.title}
                    </Link>
                    <div className="text-xs text-ink-2" dir="ltr">
                      <span className="inline-block text-end">{c.certificatePrefix}</span>
                    </div>
                  </td>
                  <td className="text-ink">{c.level}</td>
                  <td className="font-bold whitespace-nowrap text-ink">{c.fee === 0 ? 'رایگان' : faMoney(c.fee)}</td>
                  <td className="whitespace-nowrap text-ink-2">{`${faInt(c.reviewDays)} روز`}</td>
                  <td>
                    <PublishedBadge published={c.published} />
                  </td>
                  <td>
                    <Switch checked={c.published} onChange={() => toggle.mutate(c)} label={`انتشار ${c.title}`} disabled={toggle.isPending} />
                  </td>
                  <td className="max-md:ms-auto">
                    <Button asChild size="icon-sm" variant="ghost">
                      <Link to={`${MANAGE_PATH}/${c.id}`} aria-label={`ویرایش ${c.title}`}>
                        <Pencil aria-hidden="true" />
                      </Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </AdminCard>
    </div>
  );
}
