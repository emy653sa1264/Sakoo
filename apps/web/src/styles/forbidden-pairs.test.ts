import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(import.meta.dirname, '../../../..');
const tokens = JSON.parse(readFileSync(path.join(root, 'design/tokens.json'), 'utf8'));

// Weak colour combinations (measured contrast in `ratio`) that must NEVER be used as text on background,
// because each is below 4.5:1. They are deliberately absent from $pairs.
const FORBIDDEN: { text: string; bg: string; ratio: number }[] = [
  { text: 'success-text', bg: 'success-soft', ratio: 4.11 },
  { text: 'danger', bg: 'danger-soft', ratio: 3.93 },
  { text: 'muted-foreground', bg: 'muted', ratio: 4.3 },
  { text: 'muted-foreground', bg: 'primary-soft', ratio: 4.03 },
  { text: 'success-text', bg: 'muted', ratio: 4.26 },
  { text: 'danger', bg: 'muted', ratio: 4.25 },
];

const walk = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(d, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [path.join(d, e.name)] : [],
  );

/** Every quoted string / template literal: class lists live in these, one literal ~ one element's classes. */
function literals(src: string): string[] {
  return [...src.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? '');
}
const util = (kind: 'text' | 'bg', name: string) => new RegExp(String.raw`(?<![\w-])(?:[\w-]+:)*${kind}-${name}(?:/\d+)?(?![\w-])`);
const usesPair = (literal: string, text: string, bg: string) => util('text', text).test(literal) && util('bg', bg).test(literal);

describe('forbidden text/background pairs', () => {
  it('keeps $pairs free of every forbidden pair and each one really is below 4.5:1', () => {
    const list = tokens.$pairs as { fg: string; bg: string }[];
    for (const f of FORBIDDEN) {
      expect(list.some((p) => p.fg === f.text && p.bg === f.bg), `${f.text} on ${f.bg}`).toBe(false);
      expect(f.ratio).toBeLessThan(4.5);
    }
  });

  it('the detector flags weak combinations on one element and ignores the safe ones', () => {
    expect(usesPair('rounded bg-success-soft px-2 text-success-text', 'success-text', 'success-soft')).toBe(true);
    expect(usesPair('hover:bg-muted text-muted-foreground', 'muted-foreground', 'muted')).toBe(true);
    expect(usesPair('bg-primary-soft/50 md:text-muted-foreground', 'muted-foreground', 'primary-soft')).toBe(true);
    expect(usesPair('bg-danger-soft text-danger-soft-foreground', 'danger', 'danger-soft')).toBe(false);
    expect(usesPair('bg-success-soft text-success-soft-foreground', 'success-text', 'success-soft')).toBe(false);
    expect(usesPair('bg-surface text-muted-foreground', 'muted-foreground', 'muted')).toBe(false);
  });

  it.each(['apps/admin/src', 'apps/web/src'])('%s never combines a forbidden pair on one class list', (dir) => {
    const hits: string[] = [];
    for (const file of walk(path.join(root, dir))) {
      for (const l of literals(readFileSync(file, 'utf8'))) {
        for (const f of FORBIDDEN) if (usesPair(l, f.text, f.bg)) hits.push(`${path.relative(root, file)}: text-${f.text} on bg-${f.bg}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
