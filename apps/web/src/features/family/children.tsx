import { Plus, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useChildren } from './api';
import type { ChildSummary } from './types';
import { Initials, PageTitle, QueryGate } from './ui';

/** Selected child from `?child=` (defaults to the first linked child). */
export function useSelectedChild() {
  const q = useChildren();
  const [params, setParams] = useSearchParams();
  const list = q.data ?? [];
  const child = list.find((c) => c.id === params.get('child')) ?? list[0];
  const select = (id: string) =>
    setParams(
      (p) => {
        p.set('child', id);
        p.delete('skill');
        return p;
      },
      { replace: true },
    );
  return { q, children: list, child, select };
}

/** Path within the parent area that keeps the selected child. */
export const withChild = (path: string, child?: ChildSummary) => (child ? `${path}?child=${encodeURIComponent(child.id)}` : path);

export function ChildSwitcher({ items, selected, onSelect }: { items: ChildSummary[]; selected?: ChildSummary; onSelect: (id: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <div role="tablist" aria-label="انتخاب فرزند" className="-mx-1 flex min-w-0 flex-1 gap-2 overflow-x-auto px-1 py-0.5">
        {items.map((c) => {
          const on = c.id === selected?.id;
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => onSelect(c.id)}
              className={cn(
                'flex shrink-0 items-center gap-2 rounded-control border py-1.5 ps-1.5 pe-3.5 text-sm font-bold',
                on ? 'border-primary bg-primary-50 text-primary' : 'border-line bg-white text-ink-2',
              )}
            >
              <Initials name={c.name} size={26} />
              {c.name.split(' ')[0]}
            </button>
          );
        })}
      </div>
      <Button asChild variant="outline" size="icon" className="shrink-0" aria-label="افزودن فرزند">
        <Link to="/parent/link">
          <Plus aria-hidden="true" />
        </Link>
      </Button>
    </div>
  );
}

/**
 * Parent page frame: title, child switcher, and the no-children state. `children` renders for the selected child.
 */
export function ParentChildPage({ title, children }: { title: string; children: (child: ChildSummary) => ReactNode }) {
  const { q, children: list, child, select } = useSelectedChild();
  return (
    <div className="space-y-4 lg:space-y-5">
      <PageTitle title={title} />
      <QueryGate isLoading={q.isLoading} error={q.error} retry={() => q.refetch()}>
        {child ? (
          <>
            <ChildSwitcher items={list} selected={child} onSelect={select} />
            {children(child)}
          </>
        ) : (
          <EmptyState
            className="bg-white"
            icon={UserPlus}
            title="هنوز فرزندی متصل نشده"
            description="از فرزندتان بخواهید در حساب هنرجویی‌اش «اتصال حساب والدین» را بزند و کد ۶ رقمی را به شما بدهد."
            action={
              <Button asChild>
                <Link to="/parent/link">افزودن فرزند با کد</Link>
              </Button>
            }
          />
        )}
      </QueryGate>
    </div>
  );
}
