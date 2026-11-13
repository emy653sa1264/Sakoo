import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Built from parts so Tailwind's source scan never sees (and emits) the physical utilities.
const J = (...p: string[]) => p.join('');
const NEG = String.raw`(?<![\w-])`;
const PHYSICAL = new RegExp(
  NEG +
    '(' +
    [
      ...['m', 'p'].flatMap((k) => ['l', 'r'].map((d) => J(k, d, '-'))),
      J('left', '-'),
      J('right', '-'),
      J('text', '-left'),
      J('text', '-right'),
      J('space', '-x-'),
      J('inset', '-x'),
      J('translate', '-x'),
      J('float', '-'),
      J('rounded', '-l(?![a-z])'),
      J('rounded', '-r(?![a-z])'),
      J('border', '-l(?![a-z])'),
      J('border', '-r(?![a-z])'),
    ].join('|') +
    ')',
);

const walk = (d: string): string[] =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [join(d, e.name)] : [],
  );

describe('RTL hygiene', () => {
  it('no source file under apps/admin/src uses physical-direction utilities', () => {
    const hits = walk(import.meta.dirname).filter((f) => PHYSICAL.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });

  it('the pattern catches what it should and lets logical utilities through', () => {
    const bad = [J('m', 'l-2'), J('sm:p', 'r-4'), J('text', '-left'), J('space', '-x-2'), J('inset', '-x-0'), J('translate', '-x-1/2'), J('float', '-left'), J('rounded', '-l-md'), J('border', '-r')];
    for (const b of bad) expect(PHYSICAL.test(`class="${b}"`)).toBe(true);
    for (const ok of ['ms-2', 'pe-4', 'text-start', 'rounded-lg', 'rounded-md', 'border-border', 'border-e', 'inset-0', 'start-0']) {
      expect(PHYSICAL.test(`class="${ok}"`)).toBe(false);
    }
  });
});
