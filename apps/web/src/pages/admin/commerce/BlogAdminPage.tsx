import { normalizePersianText, slugSchema } from '@seko/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, FileText, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Field } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  adminCommerceKeys,
  adminCreatePost,
  adminDeletePost,
  adminFetchPosts,
  adminUpdatePost,
  type AdminPostDto,
  type PostInput,
} from '@/features/commerce/api';
import { Pill } from '@/features/commerce/ui';
import { faDate } from '@/lib/format';
import { ImagesField, Switch } from './ImagesField';
import { AdminCard, AdminSearch, ConfirmDialog, errText, LoadMore, tableCls, Thumb, usePagedList } from './parts';

interface Draft {
  title: string;
  slug: string;
  category: string;
  tags: string;
  excerpt: string;
  body: string;
  cover: string[];
  published: boolean;
}
const EMPTY: Draft = { title: '', slug: '', category: '', tags: '', excerpt: '', body: '', cover: [], published: false };
const toDraft = (p: AdminPostDto): Draft => ({ ...p, tags: p.tags.join('، '), cover: p.coverFileId ? [p.coverFileId] : [] });
type Errors = Partial<Record<keyof Draft | 'form', string>>;

function toInput(d: Draft): { value?: PostInput; errors: Errors } {
  const errors: Errors = {};
  const title = normalizePersianText(d.title).trim();
  if (title.length < 3) errors.title = 'عنوان حداقل ۳ حرف است.';
  const slug = slugSchema.safeParse(d.slug.trim());
  if (!slug.success) errors.slug = 'نامک فقط شامل حروف، اعداد و خط تیره است.';
  const category = normalizePersianText(d.category).trim();
  if (!category) errors.category = 'دسته را وارد کنید.';
  if (!d.body.trim()) errors.body = 'متن مقاله را وارد کنید.';
  const tags = [...new Set(d.tags.split(/[،,]/).map((t) => normalizePersianText(t).trim()).filter(Boolean))];
  if (tags.length > 10) errors.tags = 'حداکثر ۱۰ برچسب.';
  if (Object.keys(errors).length) return { errors };
  return {
    errors,
    value: { title, slug: slug.data!, excerpt: d.excerpt.trim(), body: d.body, coverFileId: d.cover[0] ?? null, category, tags, published: d.published },
  };
}

function diff(input: PostInput, p: AdminPostDto): Partial<PostInput> {
  const saved: PostInput = { ...p, coverFileId: p.coverFileId ?? null };
  const out: Partial<PostInput> = {};
  for (const k of Object.keys(input) as (keyof PostInput)[]) {
    if (JSON.stringify(input[k]) !== JSON.stringify(saved[k])) (out as Record<string, unknown>)[k] = input[k];
  }
  return out;
}

function PostDialog({ post, onClose }: { post?: AdminPostDto; onClose: () => void }) {
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(post ? toDraft(post) : EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const save = useMutation({
    mutationFn: (input: PostInput) => {
      if (!post) return adminCreatePost(input.coverFileId ? input : { ...input, coverFileId: undefined });
      return adminUpdatePost(post.id, diff(input, post));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'blog'] });
      qc.invalidateQueries({ queryKey: ['blog'] });
      onClose();
    },
    onError: (e) => setErrors({ form: errText(e) }),
  });
  const set = (p: Partial<Draft>) => setD((c) => ({ ...c, ...p }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { value, errors } = toInput(d);
    setErrors(errors);
    if (value) save.mutate(value);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-extrabold text-ink">{post ? 'ویرایش مطلب' : 'مطلب جدید'}</DialogTitle>
          <DialogDescription className="text-ink-2">متن با Markdown ساده: ## تیتر، - فهرست، **پررنگ**.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Field label="عنوان" required error={errors.title} className="sm:col-span-2">
            {(p) => <Input {...p} className="h-11" maxLength={160} value={d.title} onChange={(e) => set({ title: e.target.value })} />}
          </Field>
          <Field label="نامک (آدرس)" required error={errors.slug} hint="مثال: split-12-weeks">
            {(p) => <Input {...p} className="h-11 text-end" dir="ltr" maxLength={120} value={d.slug} onChange={(e) => set({ slug: e.target.value })} />}
          </Field>
          <Field label="دسته" required error={errors.category}>
            {(p) => <Input {...p} className="h-11" maxLength={40} value={d.category} onChange={(e) => set({ category: e.target.value })} />}
          </Field>
          <Field label="برچسب‌ها (با ویرگول جدا کنید)" optional error={errors.tags} className="sm:col-span-2">
            {(p) => <Input {...p} className="h-11" value={d.tags} onChange={(e) => set({ tags: e.target.value })} />}
          </Field>
          <Field label="خلاصه" optional className="sm:col-span-2">
            {(p) => <Textarea {...p} rows={2} maxLength={400} value={d.excerpt} onChange={(e) => set({ excerpt: e.target.value })} />}
          </Field>
          <Field label="متن مقاله (Markdown)" required error={errors.body} className="sm:col-span-2">
            {(p) => <Textarea {...p} rows={10} maxLength={100000} className="min-h-56" value={d.body} onChange={(e) => set({ body: e.target.value })} />}
          </Field>
          <div className="space-y-2">
            <span className="block text-sm font-bold text-ink">کاور <span className="ms-1 text-xs font-normal text-ink-2">(اختیاری)</span></span>
            <ImagesField value={d.cover} onChange={(ids) => set({ cover: ids.slice(-1) })} max={1} label="بارگذاری کاور" />
          </div>
          <div className="flex items-center gap-3 self-end">
            <Switch checked={d.published} onChange={(v) => set({ published: v })} label="انتشار فوری" />
            <span className="text-sm text-ink">{d.published ? 'منتشر شود' : 'پیش‌نویس بماند'}</span>
          </div>
          {errors.form && (
            <p role="alert" className="text-[13px] text-danger sm:col-span-2">
              {errors.form}
            </p>
          )}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              انصراف
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
              ذخیرهٔ مطلب
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** /admin/blog — posts CRUD with publish toggle and cover upload (Jp.txt «Blog Management»). */
export default function BlogAdminPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const q = usePagedList(adminCommerceKeys.posts(search), (page) => adminFetchPosts(search || undefined, page));
  const [editing, setEditing] = useState<AdminPostDto | 'new'>();
  const [deleting, setDeleting] = useState<AdminPostDto>();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'blog'] });
    qc.invalidateQueries({ queryKey: ['blog'] });
  };
  const toggle = useMutation({ mutationFn: (p: AdminPostDto) => adminUpdatePost(p.id, { published: !p.published }), onSuccess: refresh });
  const del = useMutation({ mutationFn: (p: AdminPostDto) => adminDeletePost(p.id), onSuccess: () => (refresh(), setDeleting(undefined)) });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">بلاگ</h1>
        <p className="mt-1 text-sm text-ink-2">نوشتن، انتشار و مدیریت مطالب.</p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <AdminSearch label="جستجوی مطلب" placeholder="عنوان مطلب" value={search} onChange={setSearch} />
        <Button onClick={() => setEditing('new')}>
          <Plus aria-hidden="true" />
          مطلب جدید
        </Button>
      </div>
      <AdminCard>
        {q.isLoading ? (
          <Skeleton className="m-4 h-24" />
        ) : !q.data?.items.length ? (
          <EmptyState className="m-4" icon={FileText} title="هنوز مطلبی نوشته نشده" />
        ) : (
          <table className={tableCls}>
            <thead className="bg-surface">
              <tr>
                <th>مطلب</th>
                <th>وضعیت</th>
                <th>انتشار</th>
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
                      <Thumb fileId={p.coverFileId} />
                      <div className="min-w-0">
                        <div className="font-bold text-ink">{p.title}</div>
                        <div className="text-xs text-ink-2">
                          {p.category} · ویرایش {faDate(p.updatedAt)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    {p.published ? (
                      <Pill icon={ExternalLink} tone="success">
                        منتشرشده
                      </Pill>
                    ) : (
                      <Pill icon={FileText} tone="neutral">
                        پیش‌نویس
                      </Pill>
                    )}
                  </td>
                  <td>
                    <Switch checked={p.published} onChange={() => toggle.mutate(p)} label="انتشار" disabled={toggle.isPending} />
                  </td>
                  <td className="max-md:ms-auto">
                    <div className="flex justify-end gap-1">
                      {p.published && (
                        <Button asChild size="icon-sm" variant="ghost" aria-label={`مشاهدهٔ ${p.title}`}>
                          <Link to={`/blog/${encodeURIComponent(p.slug)}`} target="_blank">
                            <ExternalLink aria-hidden="true" />
                          </Link>
                        </Button>
                      )}
                      <Button size="icon-sm" variant="ghost" aria-label={`ویرایش ${p.title}`} onClick={() => setEditing(p)}>
                        <Pencil aria-hidden="true" />
                      </Button>
                      <Button size="icon-sm" variant="ghost" className="text-danger hover:bg-danger-50 hover:text-danger" aria-label={`حذف ${p.title}`} onClick={() => setDeleting(p)}>
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <LoadMore list={q} />
      </AdminCard>
      {toggle.error && <p className="text-[13px] text-danger">{errText(toggle.error)}</p>}
      {editing && <PostDialog key={editing === 'new' ? 'new' : editing.id} post={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(undefined)}
        title="حذف مطلب"
        description={deleting ? `«${deleting.title}» برای همیشه حذف می‌شود.` : undefined}
        confirmLabel="حذف مطلب"
        danger
        busy={del.isPending}
        error={del.error ? errText(del.error) : undefined}
        onConfirm={() => deleting && del.mutate(deleting)}
      />
    </div>
  );
}
