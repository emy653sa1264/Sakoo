import { isValidSheba, shebaSchema, tomanSchema, slugSchema, WalletEntryKind, OrderStatus, PaymentPurpose, percentTotal, revenueBeneficiaryInput } from './index';

describe('revenue shares', () => {
  const on = (mode: 'percent' | 'fixed', value: number) => ({ enabled: true, mode, value });
  it('sums only enabled, active percent rules', () => {
    const bens = [
      { active: true, rules: { shop_order: on('percent', 20) } },
      { active: false, rules: { shop_order: on('percent', 50) } },
      { active: true, rules: { shop_order: on('fixed', 5_000), club_fee: on('percent', 5) } },
    ];
    expect(percentTotal('shop_order', { shop_order: on('percent', 10) }, bens)).toBe(30);
    expect(percentTotal('club_fee', undefined, bens)).toBe(5);
  });
  it('validates a beneficiary and normalises the mobile', () => {
    const ok = revenueBeneficiaryInput.parse({ name: 'مالک', kind: 'business_owner', mobile: '۰۹۱۲۱۲۳۴۵۶۷', active: true, rules: { club_fee: on('fixed', 1000) } });
    expect(ok.mobile).toBe('09121234567');
    expect(revenueBeneficiaryInput.safeParse({ name: 'x', kind: 'other', mobile: '123', active: true, rules: {} }).success).toBe(false);
    expect(revenueBeneficiaryInput.safeParse({ name: 'مالک', kind: 'other', mobile: '09121234567', active: true, rules: { club_fee: on('percent', 101) } }).success).toBe(false);
    expect(WalletEntryKind.RevenueShare).toBe('revenue_share');
  });
});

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
