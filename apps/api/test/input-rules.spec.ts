import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  isStrongPassword,
  isValidIranMobile,
  isValidIranianNationalId,
  maskNationalId,
  normalizeDigits,
} from '../src/common/input-rules';

const vec = (f: string) => JSON.parse(readFileSync(join(__dirname, '../../../packages/vectors', f), 'utf8'));
const digitVectors: { input: string; expected: string }[] = vec('persian-input.json');
const nid: { valid: string[]; validAfterNormalization: string[]; invalid: string[] } = vec('national-id.json');

describe('normalizeDigits', () => {
  it('converts Persian digits', () => expect(normalizeDigits('۰۹۱۲۳۴۵۶۷۸۹')).toBe('09123456789'));
  it('converts Arabic-Indic digits', () => expect(normalizeDigits('٠٩')).toBe('09'));
  it('leaves other text', () => expect(normalizeDigits('order #۱۲ ab')).toBe('order #12 ab'));
  it.each(digitVectors)('vector %j', ({ input, expected }) => expect(normalizeDigits(input)).toBe(expected));
});

describe('isValidIranianNationalId', () => {
  it('vector file is big enough', () => {
    expect(nid.valid.length).toBeGreaterThanOrEqual(5);
    expect(nid.invalid.length).toBeGreaterThanOrEqual(8);
  });
  it.each(nid.valid)('valid %s', (id) => expect(isValidIranianNationalId(id)).toBe(true));
  it.each(nid.invalid)('invalid %j', (id) => expect(isValidIranianNationalId(id)).toBe(false));
  it.each(nid.validAfterNormalization)('raw non-Latin-digit %s is accepted (normalised internally)', (id) => {
    expect(isValidIranianNationalId(id)).toBe(true);
    expect(isValidIranianNationalId(normalizeDigits(id))).toBe(true);
  });
});

describe('isValidIranMobile', () => {
  it('accepts 09xxxxxxxxx', () => expect(isValidIranMobile('09123456789')).toBe(true));
  it.each(['9123456789', '0912345678', '08123456789', '091234567890', '0912345678a', ''])('rejects %j', (m) =>
    expect(isValidIranMobile(m)).toBe(false),
  );
});

describe('isStrongPassword', () => {
  it('accepts letter+digit, 8+ chars', () => expect(isStrongPassword('abcdefg1')).toBe(true));
  it.each(['abcdefgh', '12345678', 'ab1', 'گذرواژه۱۲۳۴۵', 'a'.repeat(128) + '1'])('rejects %j', (p) =>
    expect(isStrongPassword(p)).toBe(false),
  );
  it('accepts exactly 128 chars', () => expect(isStrongPassword('a'.repeat(127) + '1')).toBe(true));
});

describe('maskNationalId', () => {
  it('masks middle', () => expect(maskNationalId('1234567890')).toBe('123****890'));
  it('masks Persian-digit valid-format input after normalisation', () =>
    expect(maskNationalId('۱۲۳۴۵۶۷۸۹۰')).toBe('123****890'));
  it.each(['123', '', 'abcdefghij', '12345678901', '123456789a', ' 1234567890'])('never echoes malformed %j', (v) =>
    expect(maskNationalId(v)).toBe('***'),
  );
});
