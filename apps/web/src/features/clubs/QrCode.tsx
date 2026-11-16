import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

const COLORS = { dark: '#121A4A', light: '#FFFFFF' };

/** QR rendered in the browser (the `qrcode` library is loaded on demand, so it stays out of the main bundle). */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let alive = true;
    import('qrcode')
      .then((QR) => QR.toString(value, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: COLORS }))
      .then((svg) => alive && setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`))
      .catch(() => alive && setSrc(undefined));
    return () => {
      alive = false;
    };
  }, [value]);
  return (
    <div data-testid="qr" className={cn('aspect-square bg-white', !src && 'animate-pulse bg-surface', className)}>
      {src ? <img src={src} alt={label} className="block size-full" /> : <span className="sr-only">{label}</span>}
    </div>
  );
}

/** PNG data URL of a QR code, for download. */
export async function qrPng(value: string): Promise<string> {
  const QR = await import('qrcode');
  return QR.toDataURL(value, { margin: 2, width: 600, errorCorrectionLevel: 'M', color: COLORS });
}
