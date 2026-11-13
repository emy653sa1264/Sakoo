import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('index.html', () => {
  it('sets lang="fa" dir="rtl" statically (no LTR flash)', () => {
    const html = readFileSync(resolve(import.meta.dirname, '../index.html'), 'utf8');
    const tag = html.match(/<html[^>]*>/)![0];
    expect(tag).toContain('lang="fa"');
    expect(tag).toContain('dir="rtl"');
  });
});
