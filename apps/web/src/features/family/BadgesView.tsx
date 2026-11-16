import { FileBadge, Gauge } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { faDate, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { BadgesDto } from './types';
import { BadgeGrid } from './ui';

/** «نشان‌ها و گواهی‌ها» (board 05): skill badges and official certificates in two separate tabs. */
export function BadgesView({ badges }: { badges: BadgesDto }) {
  const [tab, setTab] = useState<'skills' | 'certs'>('skills');
  const latest = badges.earned[0];
  const tabs = [
    { id: 'skills' as const, label: `نشان‌های مهارت · ${faNum(badges.earned.length)}` },
    { id: 'certs' as const, label: `گواهی رسمی · ${faNum(badges.certificates.length)}` },
  ];
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="نوع نشان" className="grid grid-cols-2 gap-1 rounded-control border border-line bg-white p-1 sm:max-w-md">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn('rounded-[10px] px-3 py-2 text-sm font-bold', tab === t.id ? 'bg-primary text-white' : 'text-ink-2')}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'skills' ? (
        <>
          {latest && (
            <div className="flex items-center gap-3 rounded-card border border-primary/15 bg-primary-50 p-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-primary text-white">
                <Gauge className="size-6" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-bold text-ink">تازه: {latest.title}</p>
                <p className="text-caption font-normal text-ink-2">{faDate(latest.awardedAt)}</p>
              </div>
            </div>
          )}
          <BadgeGrid badges={badges} />
        </>
      ) : (
        <EmptyState
          className="bg-white"
          icon={FileBadge}
          title="هنوز گواهی رسمی ندارید"
          description="گواهی‌های رسمی از کلوب حرفه‌ای‌ها صادر می‌شوند و از نشان‌های مهارت جدا هستند."
        />
      )}
    </div>
  );
}
