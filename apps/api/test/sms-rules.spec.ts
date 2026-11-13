import { DEFAULT_SMS_TEMPLATES } from '../src/settings/defaults';
import { decideSchedule, renderTemplate, tehranDayKey } from '../src/sms/sms.rules';

// Tehran is a fixed +03:30: 08:00 Tehran = 04:30Z.
const at = (h: number, m = 0) => new Date(Date.UTC(2026, 10, 13, h, m) - 210 * 60_000); // Tehran wall clock on 2026-11-13

describe('decideSchedule', () => {
  it('07:59 waits for 08:00 the same day', () => {
    expect(decideSchedule('SMS-03', at(7, 59)).sendAt).toEqual(at(8, 0));
  });
  it('08:00 and 21:59 send immediately', () => {
    expect(decideSchedule('SMS-03', at(8, 0)).sendAt).toEqual(at(8, 0));
    expect(decideSchedule('SMS-03', at(21, 59)).sendAt).toEqual(at(21, 59));
  });
  it('22:00 and 23:30 wait for 08:00 next day', () => {
    const next = new Date(at(8, 0).getTime() + 86_400_000);
    expect(decideSchedule('SMS-03', at(22, 0)).sendAt).toEqual(next);
    expect(decideSchedule('SMS-03', at(23, 30)).sendAt).toEqual(next);
  });
  it('OTP (SMS-02) is always immediate', () => {
    for (const d of [at(3), at(23, 30)]) expect(decideSchedule('SMS-02', d).sendAt).toEqual(d);
  });
  it('honours a custom window', () => {
    expect(decideSchedule('SMS-03', at(9, 0), { start: '10:00', end: '20:00' }).sendAt).toEqual(at(10, 0));
  });
});

describe('tehranDayKey', () => {
  it('rolls over at Tehran midnight, not UTC midnight', () => {
    expect(tehranDayKey(at(23, 59))).toBe('2026-11-13');
    expect(tehranDayKey(new Date(at(0, 0).getTime() + 86_400_000))).toBe('2026-11-14');
  });
});

describe('renderTemplate', () => {
  it('substitutes params', () => {
    expect(renderTemplate('SMS-04', 'دلیل: {reason}', { reason: 'x' })).toBe('دلیل: x');
  });
  it('throws on a missing param instead of leaving it blank', () => {
    expect(() => renderTemplate('SMS-04', 'دلیل: {reason}', {})).toThrow();
  });
  it('does not re-expand placeholders inside values', () => {
    expect(renderTemplate('SMS-04', '{reason}', { reason: '{code}' })).toBe('{code}');
  });
  it('SMS-07 default is the corrected text', () => {
    expect(DEFAULT_SMS_TEMPLATES['SMS-07']).toContain('۴۸ ساعت از مهلت باقی مانده است');
  });
});
