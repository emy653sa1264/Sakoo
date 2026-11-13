import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../../../..');
const tokens = JSON.parse(readFileSync(path.join(root, 'design/tokens.json'), 'utf8'));
const css = readFileSync(path.join(root, 'apps/admin/src/styles/tokens.css'), 'utf8');

const cssPrefix: Record<string, string> = {
  color: 'color',
  radius: 'radius',
  spacing: 'space',
  shadow: 'shadow',
  'font.family': 'font-family',
  'font.size': 'font-size',
};

function leaves(node: Record<string, unknown>, trail: string[] = []): [string[], string][] {
  return Object.entries(node).flatMap(([k, v]) => {
    if (k.startsWith('$')) return [];
    return typeof v === 'string' ? [[[...trail, k], v] as [string[], string]] : leaves(v as Record<string, unknown>, [...trail, k]);
  });
}

const all = leaves(tokens).map(([trail, value]) => {
  const group = trail.length === 3 ? `${trail[0]}.${trail[1]}` : trail[0];
  const name = trail[trail.length - 1];
  return { group, name, value, cssVar: `--${cssPrefix[group]}-${name}` };
});

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Every pair the integration spec (section 1B) relies on must be gated.
const requiredPairs: [string, string][] = [
  ['foreground', 'background'], ['foreground', 'surface'], ['foreground', 'muted'],
  ['muted-foreground', 'background'], ['muted-foreground', 'surface'],
  ['primary', 'background'], ['primary-foreground', 'primary'],
  ['accent-foreground', 'accent'], ['warning-foreground', 'warning'],
  ['success-text', 'surface'], ['success-text', 'background'], ['success-foreground', 'success'],
  ['secondary-text', 'surface'], ['secondary-text', 'background'],
  ['danger-foreground', 'danger'], ['danger', 'surface'], ['danger', 'background'],
  ['primary-soft-foreground', 'primary-soft'], ['success-soft-foreground', 'success-soft'],
  ['danger-soft-foreground', 'danger-soft'], ['warning-soft-foreground', 'warning-soft'],
  ['input-border', 'surface'], ['input-border', 'background'],
];

describe('design tokens', () => {
  it('has a modest number of tokens', () => {
    expect(all.length).toBeGreaterThanOrEqual(25);
    expect(all.length).toBeLessThanOrEqual(75);
  });

  it.each(all)('tokens.css declares $cssVar with the same value', ({ cssVar, value }) => {
    const m = css.match(new RegExp(String.raw`(?:^|\s)${cssVar}:\s*([^;]+);`));
    expect(m, `${cssVar} missing`).not.toBeNull();
    expect(m![1].trim()).toBe(value);
  });

  it.each(requiredPairs)('$pairs gates %s on %s', (fg, bg) => {
    const list = tokens.$pairs as { fg: string; bg: string; large?: boolean }[];
    expect(list.find((p) => p.fg === fg && p.bg === bg), 'pair missing').toBeDefined();
  });

  it.each(['accent', 'warning', 'secondary', 'success'])('white text on %s stays out of $pairs (fails 4.5:1)', (bg) => {
    expect(contrast('#FFFFFF', tokens.color[bg])).toBeLessThan(4.5);
    const list = tokens.$pairs as { fg: string; bg: string }[];
    expect(list.some((p) => p.bg === bg && tokens.color[p.fg].toUpperCase() === '#FFFFFF')).toBe(false);
  });

  it('never marks a pair as large-only', () => {
    expect((tokens.$pairs as { large?: boolean }[]).some((p) => p.large)).toBe(false);
  });

  it.each(tokens.$pairs as { fg: string; bg: string; large?: boolean }[])(
    'contrast $fg on $bg',
    ({ fg, bg, large }) => {
      const ratio = contrast(tokens.color[fg], tokens.color[bg]);
      expect(ratio).toBeGreaterThanOrEqual(large ? 3 : 4.5);
    },
  );
});
