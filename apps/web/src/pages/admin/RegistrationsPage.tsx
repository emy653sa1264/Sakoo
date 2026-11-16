import { useQuery } from '@tanstack/react-query';
import { Download, Loader2, MousePointerClick, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { adminKeys, fetchAllRegistrations, fetchDisciplines, fetchProvinces, fetchRegistrations } from '@/features/admin/api';
import { downloadText, registrationsCsv } from '@/features/admin/csv';
import { useMediaQuery } from '@/features/admin/useMediaQuery';
import { useQueueParams } from '@/features/admin/useQueueParams';
import { normalizeSearch } from '@/lib/search';
import { AdminStats } from './components/AdminStats';
import { RegistrationDetailPanel } from './components/RegistrationDetail';
import { RegistrationQueue } from './components/RegistrationQueue';
import { VideoReviewCard, WeeklyBars } from './components/WeeklyBars';

function SearchBox({ value, onChange }: { value?: string; onChange: (q: string | undefined) => void }) {
  const [text, setText] = useState(value ?? '');
  const change = useRef(onChange);
  change.current = onChange;
  useEffect(() => setText((t) => (normalizeSearch(t).trim() === (value ?? '') ? t : (value ?? ''))), [value]);
  useEffect(() => {
    const q = normalizeSearch(text).trim();
    if (q === (value ?? '')) return;
    const t = setTimeout(() => change.current(q || undefined), 350);
    return () => clearTimeout(t);
  }, [text, value]);
  return (
    <label className="relative flex h-11 w-full items-center rounded-control border border-line bg-white focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/20 sm:w-[300px]">
      <Search className="pointer-events-none absolute start-3.5 size-4 text-ink-2" aria-hidden="true" />
      <input
        type="search"
        aria-label="جستجوی درخواست"
        placeholder="نام، کد ملی یا کد پیگیری"
        maxLength={60}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="h-full w-full bg-transparent ps-10 pe-3 text-sm text-ink outline-none placeholder:text-ink-2/70"
      />
    </label>
  );
}

/** /admin/registrations — board 06 «تأیید ثبت‌نام». */
export default function RegistrationsPage() {
  const { filters, setFilters, selectedId, select } = useQueueParams();
  const wide = useMediaQuery('(min-width: 1280px)');
  const [exporting, setExporting] = useState(false);

  const list = useQuery({ queryKey: adminKeys.list(filters), queryFn: () => fetchRegistrations(filters), placeholderData: (p) => p });
  const provinces = useQuery({ queryKey: ['reference', 'provinces'], queryFn: fetchProvinces, staleTime: Infinity });
  const disciplines = useQuery({ queryKey: ['reference', 'disciplines'], queryFn: fetchDisciplines, staleTime: Infinity });

  const onSearch = (q: string | undefined) => setFilters({ q });

  /** After a decision, jump to the next row of the queue so the admin never has to go back (board 06 promise). */
  const onDecided = (id: string) => {
    const items = list.data?.items ?? [];
    const i = items.findIndex((r) => r.id === id);
    const next = items.slice(i + 1).find((r) => r.status === filters.status) ?? items.slice(0, Math.max(i, 0)).find((r) => r.status === filters.status);
    select(next?.id);
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const rows = await fetchAllRegistrations(filters);
      downloadText(`seko-registrations-${filters.status}.csv`, registrationsCsv(rows));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  };

  const detail = selectedId ? (
    <RegistrationDetailPanel id={selectedId} onClose={() => select(undefined)} onDecided={onDecided} />
  ) : null;

  return (
    <div className="space-y-5 lg:space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">تأیید ثبت‌نام</h1>
        <div className="flex items-center gap-3">
          <SearchBox value={filters.q} onChange={onSearch} />
          <Button variant="outline" onClick={exportCsv} disabled={exporting} className="shrink-0" aria-busy={exporting}>
            {exporting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
            خروجی اکسل
          </Button>
        </div>
      </header>

      <AdminStats />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_400px] xl:gap-5 2xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="min-w-0 space-y-5">
          <RegistrationQueue
            filters={filters}
            onFilters={setFilters}
            data={list.data}
            loading={list.isLoading}
            error={list.error}
            onRetry={() => list.refetch()}
            selectedId={selectedId}
            onSelect={(id) => select(id)}
            provinces={provinces.data ?? []}
            disciplines={disciplines.data ?? []}
          />
          <div className="grid gap-5 md:grid-cols-2">
            <VideoReviewCard />
            <WeeklyBars />
          </div>
        </div>

        {wide ? (
          <aside aria-label="پروندهٔ درخواست" className="sticky top-6 min-w-0 xl:row-span-1">
            {detail ?? (
              <EmptyState
                className="bg-white"
                icon={MousePointerClick}
                title="یک درخواست را انتخاب کنید"
                description="پروندهٔ کامل، مدارک و چک‌لیست بررسی اینجا نمایش داده می‌شود."
              />
            )}
          </aside>
        ) : (
          <Sheet open={!!selectedId} onOpenChange={(o) => !o && select(undefined)}>
            <SheetContent side="left" showCloseButton={false} className="gap-0 overflow-y-auto bg-white p-0 data-[side=left]:w-full data-[side=left]:sm:max-w-[480px]">
              <SheetTitle className="sr-only">پروندهٔ درخواست</SheetTitle>
              <SheetDescription className="sr-only">مدارک، چک‌لیست و تصمیم دربارهٔ درخواست</SheetDescription>
              {detail}
            </SheetContent>
          </Sheet>
        )}
      </div>
    </div>
  );
}
