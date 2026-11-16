import { cn } from '@/lib/utils';
import { arcPoint } from './SkillArc';

export type LogoVariant = 'color' | 'onDark' | 'onPrimary' | 'navy';
export type LogoSize = 'sm' | 'md' | 'lg' | 'xl';

const PALETTE: Record<LogoVariant, { arc: string; rest: string; base: string; text: string }> = {
  color: { arc: '#3A47E8', rest: '#C9CDF8', base: '#3A47E8', text: 'text-ink' },
  navy: { arc: '#121A4A', rest: '#BFC3D4', base: '#121A4A', text: 'text-ink' },
  onPrimary: { arc: '#FFFFFF', rest: 'rgb(255 255 255 / 0.45)', base: '#FFFFFF', text: 'text-white' },
  onDark: { arc: '#FFFFFF', rest: 'rgb(255 255 255 / 0.35)', base: '#FFFFFF', text: 'text-white' },
};

const SIZES: Record<LogoSize, { mark: number; text: string; gap: string }> = {
  sm: { mark: 30, text: 'text-[20px]', gap: 'gap-2' },
  md: { mark: 50, text: 'text-[38px]', gap: 'gap-3' },
  lg: { mark: 60, text: 'text-[44px]', gap: 'gap-4' },
  xl: { mark: 96, text: 'text-[88px]', gap: 'gap-5' },
};

/** The brand mark: a 180° arc on a baseline, saffron dot where progress stands. */
export function LogoMark({ variant = 'color', width = 44, className }: { variant?: LogoVariant; width?: number; className?: string }) {
  const c = PALETTE[variant];
  const cx = 20;
  const cy = 19;
  const r = 12.5;
  const s = arcPoint(cx, cy, r, 0);
  const p = arcPoint(cx, cy, r, 0.8);
  const e = arcPoint(cx, cy, r, 1);
  return (
    <svg width={width} height={(width * 28) / 40} viewBox="0 0 40 28" fill="none" aria-hidden="true" className={className}>
      <path d={`M ${p.x} ${p.y} A ${r} ${r} 0 0 1 ${e.x} ${e.y}`} stroke={c.rest} strokeWidth={4.5} strokeLinecap="round" />
      <path d={`M ${s.x} ${s.y} A ${r} ${r} 0 0 1 ${p.x} ${p.y}`} stroke={c.arc} strokeWidth={4.5} strokeLinecap="round" />
      <line x1={5} y1={25} x2={35} y2={25} stroke={c.base} strokeWidth={4} strokeLinecap="round" />
      <circle cx={p.x} cy={p.y} r={3.6} fill="#E8A317" />
    </svg>
  );
}

export interface LogoProps {
  variant?: LogoVariant;
  size?: LogoSize;
  markOnly?: boolean;
  className?: string;
}

/** «سِکو» logo: wordmark + arc mark (board 01). */
export function Logo({ variant = 'color', size = 'md', markOnly = false, className }: LogoProps) {
  const sz = SIZES[size];
  return (
    <span role="img" aria-label="سِکو" className={cn('inline-flex items-center', sz.gap, className)}>
      {/* Mark first: in RTL it sits at the start (right) of the wordmark, as on every board. */}
      <LogoMark variant={variant} width={sz.mark} />
      {!markOnly && (
        <span aria-hidden="true" className={cn('font-black leading-none', sz.text, PALETTE[variant].text)}>
          سِکو
        </span>
      )}
    </span>
  );
}
