import { Bell, ChevronLeft, Loader2, LogOut, Plus, Unlink, UserPlus, Wallet, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useChildren, useUnlinkChild } from '@/features/family/api';
import type { ChildSummary } from '@/features/family/types';
import { Initials, Panel, QueryGate } from '@/features/family/ui';
import { displayName, useAuth } from '@/lib/auth';
import { faNum } from '@/lib/format';

const LINKS: { to: string; label: string; hint: string; icon: LucideIcon }[] = [
  { to: '/parent/wallet', label: 'کیف پول', hint: 'موجودی و تراکنش‌ها', icon: Wallet },
  { to: '/parent/notifications', label: 'اعلان‌ها', hint: 'حضور، پیشرفت و پیام‌ها', icon: Bell },
];

function UnlinkDialog({ child, onClose }: { child: ChildSummary | null; onClose: () => void }) {
  const unlink = useUnlinkChild();
  return (
    <Dialog
      open={!!child}
      onOpenChange={(o) => {
        if (!o) {
          unlink.reset();
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-extrabold text-ink">قطع اتصال {child?.name}؟</DialogTitle>
          <DialogDescription className="text-ink-2">
            دیگر حضور، پیشرفت و پرداخت‌های {child?.name.split(' ')[0]} را نمی‌بینید و گفت‌وگو با مربی‌اش بسته می‌شود. برای اتصال دوباره به کد تازه از حساب
            فرزندتان نیاز دارید.
          </DialogDescription>
        </DialogHeader>
        {unlink.error && (
          <p role="alert" className="text-[13px] text-danger">
            {unlink.error.message}
          </p>
        )}
        <DialogFooter className="bg-surface">
          <Button variant="outline" onClick={onClose}>
            انصراف
          </Button>
          <Button
            variant="destructive"
            disabled={unlink.isPending}
            onClick={() => child && unlink.mutate(child.id, { onSuccess: onClose })}
          >
            {unlink.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
            قطع اتصال
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** /parent/profile — account, linked children (unlink / link another), shortcuts and sign out. */
export default function ParentProfilePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const kids = useChildren();
  const [target, setTarget] = useState<ChildSummary | null>(null);
  if (!user) return null;
  const name = displayName(user);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-3">
        <Initials name={name} size={56} />
        <div className="min-w-0">
          <h1 className="truncate text-[22px] font-extrabold text-ink">{name}</h1>
          <p className="text-caption font-normal text-ink-2">
            حساب والدین · <span dir="ltr">{faNum(user.mobile)}</span>
          </p>
        </div>
      </div>

      <Panel
        title="فرزندان من"
        action={
          <Button asChild variant="outline" size="sm">
            <Link to="/parent/link">
              <Plus aria-hidden="true" />
              افزودن فرزند
            </Link>
          </Button>
        }
      >
        <QueryGate isLoading={kids.isLoading} error={kids.error} retry={() => kids.refetch()}>
          {kids.data?.length ? (
            <ul aria-label="فرزندان متصل" className="divide-y divide-line">
              {kids.data.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-3">
                  <Initials name={c.name} size={44} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-bold text-ink">{c.name}</div>
                    <div className="truncate text-caption font-normal text-ink-2">
                      {[
                        c.belt ? `کمربند ${c.belt}` : null,
                        c.coaches.length ? `${c.coaches.length > 1 ? 'مربیان' : 'مربی'}: ${c.coaches.map((x) => x.name).join('، ')}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'هنرجو'}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm" className="shrink-0 text-danger hover:text-danger" onClick={() => setTarget(c)} aria-label={`قطع اتصال ${c.name}`}>
                    <Unlink aria-hidden="true" />
                    <span className="hidden min-[400px]:inline">قطع اتصال</span>
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={UserPlus} title="هنوز فرزندی متصل نشده" description="کد ۶ رقمی را از حساب هنرجویی فرزندتان بگیرید." action={<Button asChild><Link to="/parent/link">اتصال فرزند</Link></Button>} />
          )}
        </QueryGate>
      </Panel>

      <nav aria-label="بخش‌های حساب" className="overflow-hidden rounded-card border border-line/70 bg-white">
        {LINKS.map((l) => (
          <Link key={l.to} to={l.to} className="flex items-center gap-3 border-b border-line px-4 py-3.5 last:border-b-0 hover:bg-surface">
            <span className="grid size-10 place-items-center rounded-control bg-primary-50 text-primary">
              <l.icon className="size-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-ink">{l.label}</span>
              <span className="block text-caption font-normal text-ink-2">{l.hint}</span>
            </span>
            <ChevronLeft className="size-4 text-ink-2" aria-hidden="true" />
          </Link>
        ))}
      </nav>

      <Button
        variant="outline"
        className="w-full text-danger"
        onClick={async () => {
          await logout();
          navigate('/');
        }}
      >
        <LogOut aria-hidden="true" />
        خروج از حساب
      </Button>

      <UnlinkDialog child={target} onClose={() => setTarget(null)} />
    </div>
  );
}
