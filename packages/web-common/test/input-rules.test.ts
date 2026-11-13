import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isStrongPassword,
  isValidIranMobile,
  isValidIranianNationalId,
  maskNationalId,
  normalizeDigits,
} from '../src/index';

// Same vector files as apps/api/test/input-rules.spec.ts: proves both TS copies behave identically.
const vec = (f: string) => JSON.parse(readFileSync(join(import.meta.dirname, '../../vectors', f), 'utf8'));
type Rep = { unit: string; times: number };
type DigitVec = { input?: string; expected?: string; repeat?: Rep; expectedRepeat?: Rep };
const expand = (r: Rep) => r.unit.repeat(r.times);
const digitVectors: { input: string; expected: string }[] = (vec('persian-input.json') as DigitVec[]).map((v) => ({
  input: v.repeat ? expand(v.repeat) : (v.input as string),
  expected: v.expectedRepeat ? expand(v.expectedRepeat) : (v.expected as string),
}));
const nid: { valid: string[]; validAfterNormalization: string[]; invalid: string[] } = vec('national-id.json');
const mobile: { valid: string[]; invalid: string[] } = vec('mobile.json');
const password: { valid: string[]; invalid: string[] } = vec('password.json');
const mask: { input: string; expected: string }[] = vec('mask.json');
const show = (s: string) => (s.length > 40 ? `${s.slice(0, 12)}…(${s.length} chars)` : JSON.stringify(s));
const cases = (xs: string[]) => xs.map((x) => [show(x), x] as const);

describe('normalizeDigits (all vectors)', () => {
  it.each(digitVectors.map((v) => [show(v.input), v] as const))('vector %s', (_n, v) =>
    expect(normalizeDigits(v.input)).toBe(v.expected),
  );
});

describe('isValidIranianNationalId', () => {
  it('vector file is big enough', () => {
    expect(nid.valid.length).toBeGreaterThanOrEqual(5);
    expect(nid.invalid.length).toBeGreaterThanOrEqual(8);
  });
  it.each(cases(nid.valid))('valid %s', (_n, id) => expect(isValidIranianNationalId(id)).toBe(true));
  it.each(cases(nid.validAfterNormalization))('valid after normalisation %s', (_n, id) => {
    expect(isValidIranianNationalId(id)).toBe(true);
    expect(isValidIranianNationalId(normalizeDigits(id))).toBe(true);
  });
  it.each(cases(nid.invalid))('invalid %s', (_n, id) => expect(isValidIranianNationalId(id)).toBe(false));
  it('rejects over-long input by the length guard', () =>
    expect(isValidIranianNationalId(' '.repeat(31) + nid.valid[0])).toBe(false));
});

describe('isValidIranMobile', () => {
  it.each(cases(mobile.valid))('valid %s', (_n, m) => expect(isValidIranMobile(m)).toBe(true));
  it.each(cases(mobile.invalid))('invalid %s', (_n, m) => expect(isValidIranMobile(m)).toBe(false));
});

describe('isStrongPassword', () => {
  it.each(cases(password.valid))('valid %s', (_n, p) => expect(isStrongPassword(p)).toBe(true));
  it.each(cases(password.invalid))('invalid %s', (_n, p) => expect(isStrongPassword(p)).toBe(false));
});

describe('maskNationalId', () => {
  it.each(mask.map((m) => [show(m.input), m] as const))('mask %s', (_n, m) =>
    expect(maskNationalId(m.input)).toBe(m.expected),
  );
});
