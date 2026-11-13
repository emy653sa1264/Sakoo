import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

/** Copies the exact (Latin) string; announces the result for screen readers (also on repeated copies). */
export function CopyButton({ label, value }: { label: string; value: string }) {
  const [msg, setMsg] = useState('');
  const btn = useRef<HTMLButtonElement>(null);
  const toggle = useRef(false);

  const announce = (text: string) => {
    // a zero-width suffix alternates so the live region text changes and is re-announced
    toggle.current = !toggle.current;
    setMsg(text + (toggle.current ? '' : '\u200b'));
  };

  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('aria-hidden', 'true');
        ta.setAttribute('tabindex', '-1');
        ta.readOnly = true;
        Object.assign(ta.style, { position: 'fixed', top: '0', insetInlineStart: '-9999px', opacity: '0', pointerEvents: 'none' });
        document.body.appendChild(ta);
        ta.select();
        let ok: boolean | undefined;
        try {
          ok = document.execCommand?.('copy');
        } finally {
          ta.remove();
          btn.current?.focus();
        }
        if (!ok) throw new Error('copy failed');
      }
      announce('کپی شد');
    } catch {
      announce('کپی نشد');
    }
  };
  return (
    <span className="inline-flex items-center gap-2">
      <Button ref={btn} variant="ghost" size="sm" aria-label={`کپی ${label}`} onClick={() => void copy()}>
        کپی
      </Button>
      <span role="status" className="text-xs text-foreground-secondary">
        {msg}
      </span>
    </span>
  );
}
