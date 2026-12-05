import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { fetchFileBlob } from '@/features/admin/api';
import { adminCommerceKeys, adminSetStoreTerms, type AdminStoreDto } from '@/features/commerce/api';
import { uploadFile } from '@/lib/api';
import { faNum, parseFaNumber } from '@/lib/format';
import { errText } from './parts';

/** The signed contract of one store: its commission, number, date and PDF copy. */
export function StoreContract({ store, onDone }: { store: AdminStoreDto; onDone: () => void }) {
  const qc = useQueryClient();
  const [percent, setPercent] = useState(store.commissionPercent === null ? '' : faNum(String(store.commissionPercent)));
  const [number, setNumber] = useState(store.contractNumber);
  const [date, setDate] = useState(store.contractDate);
  const [file, setFile] = useState<File>();
  const save = useMutation({
    mutationFn: async () => {
      const commissionPercent = percent.trim() ? parseFaNumber(percent) : null;
      if (commissionPercent !== null && !(Number.isInteger(commissionPercent) && commissionPercent >= 0 && commissionPercent <= 100)) {
        throw new Error('درصد کارمزد باید عددی بین ۰ تا ۱۰۰ باشد.');
      }
      const contractFileId = file ? (await uploadFile('document', file)).id : undefined;
      return adminSetStoreTerms(store.id, { commissionPercent, contractNumber: number, contractDate: date, ...(contractFileId ? { contractFileId } : {}) });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: adminCommerceKeys.stores });
      onDone();
    },
  });
  const open = useMutation({
    mutationFn: () => fetchFileBlob(store.contractFileId!),
    onSuccess: (blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `contract-${store.slug}.${blob.type.split('/')[1] ?? 'pdf'}`;
      a.click();
      URL.revokeObjectURL(a.href);
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  const error = save.error ?? open.error;
  return (
    <form aria-label={`قرارداد ${store.name}`} onSubmit={submit} noValidate className="grid gap-3 border-t border-line bg-surface p-4 sm:grid-cols-2">
      <label className="block text-sm font-bold text-ink">
        کارمزد سکو (٪)؛ خالی = کارمزد عمومی
        <Input inputMode="numeric" className="mt-1" value={percent} onChange={(e) => setPercent(e.target.value)} />
      </label>
      <label className="block text-sm font-bold text-ink">
        شمارهٔ قرارداد
        <Input className="mt-1" maxLength={60} value={number} onChange={(e) => setNumber(e.target.value)} />
      </label>
      <label className="block text-sm font-bold text-ink">
        تاریخ قرارداد
        <Input className="mt-1" maxLength={20} placeholder="۱۴۰۵/۰۹/۱۴" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className="block text-sm font-bold text-ink">
        نسخهٔ امضاشده (PDF یا تصویر)
        <input type="file" accept="application/pdf,image/jpeg,image/png" className="mt-2 block text-sm" onChange={(e) => setFile(e.target.files?.[0])} />
      </label>
      <p className="text-[13px] text-ink-2 sm:col-span-2">درصد جدید فقط برای سفارش‌هایی است که از این پس پرداخت می‌شوند.</p>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" disabled={save.isPending}>ذخیرهٔ قرارداد</Button>
        {store.contractFileId && (
          <Button type="button" variant="outline" disabled={open.isPending} onClick={() => open.mutate()}>دانلود نسخهٔ قرارداد</Button>
        )}
        <Button type="button" variant="outline" onClick={onDone}>بستن</Button>
      </div>
      {error && <p role="alert" className="text-[13px] text-danger sm:col-span-2">{errText(error)}</p>}
    </form>
  );
}
