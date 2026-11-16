import { describe, expect, it } from 'vitest';
import { safeNext } from './nav';

describe('safeNext (post-login redirect target)', () => {
  it('keeps same-site paths with query and hash', () => {
    expect(safeNext('/coach')).toBe('/coach');
    expect(safeNext('/register?role=coach#docs')).toBe('/register?role=coach#docs');
  });

  it.each([
    null,
    '',
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/\\/evil.example',
    '/%5Cevil.example',
    '/%2F/evil.example',
    '/\tevil',
    'javascript:alert(1)',
    'coach',
  ])('rejects %j', (next) => {
    expect(safeNext(next)).toBeNull();
  });
});
