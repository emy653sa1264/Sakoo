import { isValidSheba, shebaSchema, tomanSchema, slugSchema, WalletEntryKind, OrderStatus, PaymentPurpose } from './index';

describe('sheba', () => {
  it('accepts checksum-valid IR numbers in any digit script and spacing', () => {
    expect(isValidSheba('IR062960000000100324200001')).toBe(true);
    expect(isValidSheba('ir06 2960 0000 0010 0324 2000 01')).toBe(true);
    expect(isValidSheba('IR۰۶۲۹۶۰۰۰۰۰۰۰۱۰۰۳۲۴۲۰۰۰۰۱')).toBe(true);
  });
  it('rejects bad checksum, length or country', () => {
    expect(isValidSheba('IR062960000000100324200002')).toBe(false);
    expect(isValidSheba('IR06296000000010032420000')).toBe(false);
    expect(isValidSheba('DE062960000000100324200001')).toBe(false);
    expect(isValidSheba('')).toBe(false);
  });
  it('schema normalizes to upper-case compact form', () => {
    expect(shebaSchema.parse('ir06 2960 0000 0010 0324 2000 01')).toBe('IR062960000000100324200001');
    expect(shebaSchema.safeParse('IR062960000000100324200002').success).toBe(false);
  });
});

describe('toman', () => {
  it('accepts positive integers, including Persian-digit strings', () => {
    expect(tomanSchema.parse(50000)).toBe(50000);
    expect(tomanSchema.parse('۵۰۰۰۰')).toBe(50000);
  });
  it('rejects zero, negatives and fractions', () => {
    expect(tomanSchema.safeParse(0).success).toBe(false);
    expect(tomanSchema.safeParse(-5).success).toBe(false);
    expect(tomanSchema.safeParse(10.5).success).toBe(false);
  });
});

describe('slug', () => {
  it('allows latin and Persian words joined by hyphens', () => {
    expect(slugSchema.parse('taekwondo-basics')).toBe('taekwondo-basics');
    expect(slugSchema.parse('آموزش-تکواندو')).toBe('آموزش-تکواندو');
    expect(slugSchema.safeParse('bad slug').success).toBe(false);
    expect(slugSchema.safeParse('-x').success).toBe(false);
  });
});

describe('wallet enums', () => {
  it('exposes the values the api stores', () => {
    expect(WalletEntryKind.Topup).toBe('topup');
    expect(Object.values(OrderStatus)).toEqual(['pending_payment', 'paid', 'processing', 'shipped', 'delivered', 'cancelled']);
    expect(Object.values(PaymentPurpose)).toContain('wallet_topup');
  });
});
