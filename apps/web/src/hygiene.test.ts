import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const webSrc = import.meta.dirname;
const root = path.resolve(webSrc, '../../..');
const adminSrc = path.join(root, 'apps/admin/src');
const commonSrc = path.join(root, 'packages/web-common/src');

const walk = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(d, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [path.join(d, e.name)] : [],
  );
const sources = (dir: string) => walk(dir).map((f) => ({ f, text: readFileSync(f, 'utf8') }));
const rel = (f: string) => path.relative(root, f).replaceAll('\\', '/');

// Built from parts so Tailwind's source scan never sees (and emits) the forbidden utilities.
const J = (...p: string[]) => p.join('');

describe('RTL hygiene', () => {
  const NEG = String.raw`(?<![\w-])`;
  const PHYSICAL = new RegExp(
    NEG +
      '(' +
      [
        ...['m', 'p'].flatMap((k) => ['l', 'r'].map((d) => J(k, d, '-'))),
        J('left', '-'), J('right', '-'), J('text', '-left'), J('text', '-right'), J('space', '-x-'), J('inset', '-x'),
        J('translate', '-x'), J('float', '-'), J('rounded', '-l(?![a-z])'), J('rounded', '-r(?![a-z])'),
        J('border', '-l(?![a-z])'), J('border', '-r(?![a-z])'),
      ].join('|') +
      ')',
  );

  it('no source under apps/web/src or packages/web-common/src uses physical-direction utilities', () => {
    const hits = [...sources(webSrc), ...sources(commonSrc)].filter((s) => PHYSICAL.test(s.text)).map((s) => rel(s.f));
    expect(hits).toEqual([]);
  });

  it('the pattern catches what it should and lets logical utilities through', () => {
    for (const b of [J('m', 'l-2'), J('sm:p', 'r-4'), J('text', '-left'), J('space', '-x-2'), J('inset', '-x-0'), J('translate', '-x-1/2'), J('float', '-left'), J('rounded', '-l-md'), J('border', '-r')]) {
      expect(PHYSICAL.test(`class="${b}"`)).toBe(true);
    }
    for (const ok of ['ms-2', 'pe-4', 'text-start', 'rounded-lg', 'border-border', 'border-e', 'inset-0', 'start-0', 'border-s-4']) {
      expect(PHYSICAL.test(`class="${ok}"`)).toBe(false);
    }
  });
});

describe('colours come from tokens only', () => {
  const LITERAL = /#[0-9a-fA-F]{3,8}(?![\w-])|\brgba?\(|\bhsla?\(/;

  it('no hex/rgb/hsl literal in apps/web/src (tokens.css and public/offline.html are the only places)', () => {
    const hits = sources(webSrc).filter((s) => LITERAL.test(s.text)).map((s) => rel(s.f));
    expect(hits).toEqual([]);
  });

  it('the scan itself catches literals', () => {
    for (const bad of ['#0B3D91', '#fff', 'rgba(0,0,0,.4)', 'color: #12345678']) expect(LITERAL.test(bad)).toBe(true);
    for (const ok of ['href="#main"', 'text-primary', 'var(--color-primary)']) expect(LITERAL.test(ok)).toBe(false);
  });
});

describe('focus ring', () => {
  const FORBIDDEN = new RegExp(String.raw`(?<![\w-])(?:[\w-]+:)*(?:${J('outline', '-none')}|${J('outline', '-hidden')}|${J('outline', '-0')})(?![\w-])`);
  const RING = 'focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
  const all = [...sources(webSrc), ...sources(adminSrc), ...sources(commonSrc)];

  it('never removes outlines in web, admin or web-common', () => {
    expect(all.filter((s) => FORBIDDEN.test(s.text)).map((s) => rel(s.f))).toEqual([]);
    expect(FORBIDDEN.test(`class="focus:${J('outline', '-none')}"`)).toBe(true);
  });

  it('the shared ring and the Button use the exact classes', () => {
    expect(readFileSync(path.join(webSrc, 'lib/ui.ts'), 'utf8')).toContain(RING);
    expect(readFileSync(path.join(webSrc, 'components/ui/button.tsx'), 'utf8')).toContain(RING);
  });

  it('every web file with native interactive elements uses the shared ring (or Button/buttonVariants)', () => {
    const offenders = sources(webSrc)
      .filter((s) => !s.f.replaceAll('\\', '/').endsWith('components/ui/button.tsx') && /<(button|a|Link|NavLink)\b/.test(s.text))
      .filter((s) => !/FOCUS_RING|buttonVariants|<Button\b/.test(s.text))
      .map((s) => rel(s.f));
    expect(offenders).toEqual([]);
  });
});
