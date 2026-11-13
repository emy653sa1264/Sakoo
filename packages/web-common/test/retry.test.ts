import { describe, expect, it } from 'vitest';
import { MAX_COUNTDOWN_SECONDS, clampCountdownSeconds } from '../src/countdown';

describe('clampCountdownSeconds', () => {
  it.each([NaN, 0, -5, -Infinity, undefined, null, 'x', 0.2 - 0.2])('treats %j as no countdown', (v) => {
    expect(clampCountdownSeconds(v)).toBe(0);
  });
  it('keeps sane values (rounded up)', () => {
    expect(clampCountdownSeconds(30)).toBe(30);
    expect(clampCountdownSeconds(1.2)).toBe(2);
  });
  it('clamps huge and infinite values to 24 h', () => {
    expect(MAX_COUNTDOWN_SECONDS).toBe(86_400);
    expect(clampCountdownSeconds(10 ** 12)).toBe(86_400);
    expect(clampCountdownSeconds(Infinity)).toBe(86_400);
    expect(clampCountdownSeconds(Number.MAX_SAFE_INTEGER)).toBe(86_400);
  });
});
