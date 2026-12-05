import { Check, Link2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth';

/** For an approved coach: copies a store (or product) link that credits them when their students buy. */
export function CoachStoreLink({ path = '/shop', className }: { path?: string; className?: string }) {
  const { user } = useAuth();
  const [state, setState] = useState<'copied' | 'shown'>();
  const code = user?.roles.find((r) => r.role === 'coach' && r.status === 'approved')?.coachCode;
  if (!code) return null;
  const url = `${window.location.origin}${path}?ref=${code}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState('copied');
    } catch {
      setState('shown');
    }
  };
  return (
    <div className={className}>
      <Button type="button" variant="outline" onClick={copy}>
        {state === 'copied' ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
        {state === 'copied' ? 'لینک کپی شد' : 'کپی لینک فروشگاه من'}
      </Button>
      <p className="mt-1.5 text-[13px] text-ink-2">اگر شاگردان و والدین آن‌ها از این لینک خرید کنند، سهم مربی می‌گیرید.</p>
      {state === 'shown' && <p dir="ltr" className="mt-1 text-[13px] break-all text-ink">{url}</p>}
    </div>
  );
}
