import { toAsciiDigits } from '@seko/shared';
import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useLinkChild } from '@/features/family/api';
import { PageTitle, Panel } from '@/features/family/ui';
import { faNum } from '@/lib/format';

/** /parent/link — enter the 6-digit code the child generated in «اتصال حساب والدین». */
export default function ParentLinkChildPage() {
  const [raw, setRaw] = useState('');
  const m = useLinkChild();
  const navigate = useNavigate();
  const code = toAsciiDigits(raw).replace(/\D/g, '').slice(0, 6);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) return;
    m.mutate(code, {
      onSuccess: (child) => {
        toast.success(`${child.name} به حساب شما متصل شد.`);
        navigate(`/parent?child=${encodeURIComponent(child.id)}`);
      },
    });
  };

  return (
    <div className="mx-auto max-w-xl space-y-4 lg:space-y-5">
      <PageTitle title="افزودن فرزند" subtitle="کد ۶ رقمی را از حساب هنرجویی فرزندتان بگیرید." />
      <Panel as="div">
        <form onSubmit={submit} noValidate className="space-y-4">
          <div className="mx-auto grid size-14 place-items-center rounded-full bg-primary-50 text-primary">
            <UserPlus className="size-6" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="link-code">کد ۶ رقمی</Label>
            <Input
              id="link-code"
              dir="ltr"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={faNum(code)}
              onChange={(e) => setRaw(e.target.value)}
              placeholder="••••••"
              aria-invalid={!!m.error}
              aria-describedby="link-code-hint"
              className="h-14 text-center text-[26px] font-black tracking-[0.4em]"
            />
            <p id="link-code-hint" className="text-caption font-normal text-ink-2">
              فرزندتان در «پروفایل ← اتصال حساب والدین» کد را می‌سازد. کد ۷ روز اعتبار دارد و یک‌بار مصرف است.
            </p>
          </div>
          {m.error && (
            <p role="alert" className="text-sm text-danger">
              {m.error.message}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={code.length !== 6 || m.isPending}>
            {m.isPending ? 'در حال اتصال…' : 'اتصال'}
          </Button>
        </form>
      </Panel>
    </div>
  );
}
