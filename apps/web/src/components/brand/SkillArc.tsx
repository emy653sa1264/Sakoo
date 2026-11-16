import { faPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface SkillArcProps {
  /** 0–100; out-of-range values are clamped, NaN → 0. */
  value: number;
  /** Width in px; height is ~0.62 × size. */
  size?: number;
  label?: string;
  sublabel?: string;
  tone?: 'primary' | 'onDark';
  className?: string;
}

export function clampPct(v: number): number {
  if (!Number.isFinite(v)) return v === Infinity ? 100 : 0;
  return Math.min(100, Math.max(0, v));
}

/** Point on the upper semicircle; t=0 → inline-left end, t=1 → right end. */
export function arcPoint(cx: number, cy: number, r: number, t: number) {
  const a = Math.PI * (1 - t);
  return { x: +(cx + r * Math.cos(a)).toFixed(2), y: +(cy - r * Math.sin(a)).toFixed(2) };
}

/** 180° skill gauge (board 01 «کمان پیشرفت»). */
export function SkillArc({ value, size = 160, label, sublabel, tone = 'primary', className }: SkillArcProps) {
  const v = Math.round(clampPct(value) * 10) / 10;
  const stroke = Math.max(6, Math.round(size * 0.085));
  const r = (size - stroke) / 2 - 4;
  const cx = size / 2;
  const cy = r + stroke / 2 + 4;
  const h = cy + stroke / 2 + 2;
  const start = arcPoint(cx, cy, r, 0);
  const end = arcPoint(cx, cy, r, 1);
  const p = arcPoint(cx, cy, r, v / 100);
  const track = `M ${start.x} ${cy} A ${r} ${r} 0 0 1 ${end.x} ${cy}`;
  const progress = `M ${start.x} ${cy} A ${r} ${r} 0 0 1 ${p.x} ${p.y}`;
  const dark = tone === 'onDark';

  return (
    <div
      role="meter"
      aria-label={label ?? 'پیشرفت'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={v}
      aria-valuetext={faPercent(v)}
      className={cn('inline-flex flex-col items-center', className)}
      style={{ width: size }}
    >
      <div className="relative" style={{ width: size, height: h }}>
        <svg width={size} height={h} viewBox={`0 0 ${size} ${h}`} aria-hidden="true" className="overflow-visible">
          <path d={track} fill="none" stroke={dark ? 'rgb(255 255 255 / 0.14)' : '#ECEEFD'} strokeWidth={stroke} strokeLinecap="round" />
          {v > 0 && (
            <path d={progress} fill="none" stroke={dark ? '#FFFFFF' : '#3A47E8'} strokeWidth={stroke} strokeLinecap="round" />
          )}
          <circle cx={p.x} cy={p.y} r={stroke * 0.62} fill="#E8A317" stroke={dark ? '#121A4A' : '#FFFFFF'} strokeWidth={stroke * 0.3} />
        </svg>
        <span
          className={cn('absolute inset-x-0 text-center font-black leading-none', dark ? 'text-white' : 'text-ink')}
          style={{ bottom: stroke * 0.6, fontSize: Math.round(size * 0.2) }}
        >
          {faPercent(v)}
        </span>
      </div>
      {label && <span className={cn('mt-3 text-[15px] font-bold', dark ? 'text-white' : 'text-ink')}>{label}</span>}
      {sublabel && <span className={cn('text-caption font-normal', dark ? 'text-white/70' : 'text-ink-2')}>{sublabel}</span>}
    </div>
  );
}
