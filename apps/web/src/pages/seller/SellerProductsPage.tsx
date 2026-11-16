import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PackageOpen, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { AdminProductDto } from '@/features/commerce/api';
import { ProductDialog } from '@/features/commerce/ProductDialog';
import { PageTitle } from '@/features/commerce/ui';
import { fetchSellerProducts, sellerCreateProduct, sellerKeys, sellerUpdateProduct } from '@/features/seller/api';
import { faInt, faMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Switch } from '@/pages/admin/commerce/ImagesField';
import { AdminCard, AdminSearch, errText, LoadMore, tableCls, Thumb, usePagedList } from '@/pages/admin/commerce/parts';

/** `/seller/products` — the seller's own products: create, edit, stock and visibility (live at once). */
export default function SellerProductsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const q = usePagedList(sellerKeys.products(search), (page) => fetchSellerProducts(search || undefined, page));
  const [editing, setEditing] = useState<AdminProductDto | 'new'>();
  const toggle = useMutation({
    mutationFn: (p: AdminProductDto) => sellerUpdateProduct(p.id, { active: !p.active }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['seller', 'products'] });
      qc.invalidateQueries({ queryKey: ['shop'] });
    },
  });

  return (
    <div className="space-y-5">
      <PageTitle
        title="محصولات"
        subtitle="محصولات شما بلافاصله در فروشگاه سِکو با نام فروشگاهتان نمایش داده می‌شوند."
        action={
          <Button onClick={() => setEditing('new')}>
            <Plus aria-hidden="true" />
            محصول جدید
          </Button>
        }
      />
      <AdminSearch label="جستجوی محصول" placeholder="نام محصول" value={search} onChange={setSearch} />
      <AdminCard>
        {q.isLoading ? (
          <Skeleton className="m-4 h-24" />
        ) : !q.data?.items.length ? (
          <EmptyState className="m-4" icon={PackageOpen} title="هنوز محصولی ثبت نکرده‌اید" description="با «محصول جدید» اولین محصول فروشگاهتان را اضافه کنید." />
        ) : (
          <table className={tableCls}>
            <thead className="bg-surface">
              <tr>
                <th>محصول</th>
                <th>قیمت</th>
                <th>موجودی</th>
                <th>نمایش</th>
                <th>
                  <span className="sr-only">اقدام</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {q.data.items.map((p) => (
                <tr key={p.id}>
                  <td className="max-md:w-full">
                    <div className="flex items-center gap-3">
                      <Thumb fileId={p.imageFileIds[0]} />
                      <div className="min-w-0">
                        <div className="font-bold text-ink">{p.title}</div>
                        <div className="text-xs text-ink-2">{p.category}</div>
                        {p.adminDisabled && <div className="text-xs font-bold text-danger">غیرفعال‌شده توسط مدیر</div>}
                      </div>
                    </div>
                  </td>
                  <td className="font-extrabold whitespace-nowrap text-ink">{faMoney(p.price)}</td>
                  <td className={cn('whitespace-nowrap', p.stock === 0 ? 'font-bold text-danger' : 'text-ink')}>{faInt(p.stock)} عدد</td>
                  <td>
                    <Switch checked={p.active} onChange={() => toggle.mutate(p)} label="نمایش در فروشگاه" disabled={toggle.isPending || !!p.adminDisabled} />
                  </td>
                  <td className="max-md:ms-auto">
                    <div className="flex justify-end">
                      <Button size="icon-sm" variant="ghost" aria-label={`ویرایش ${p.title}`} onClick={() => setEditing(p)}>
                        <Pencil aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {toggle.error && <p className="px-4 pb-3 text-[13px] text-danger">{errText(toggle.error)}</p>}
        <LoadMore list={q} />
      </AdminCard>
      {editing && (
        <ProductDialog
          key={editing === 'new' ? 'new' : editing.id}
          open
          product={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(undefined)}
          create={sellerCreateProduct}
          update={sellerUpdateProduct}
          invalidate={[['seller', 'products'], sellerKeys.dashboard]}
        />
      )}
    </div>
  );
}
