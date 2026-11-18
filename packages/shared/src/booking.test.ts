import { BookingCancelInput, BookingCreateInput, slotKey } from './booking';
import { PaymentPurpose, WalletEntryKind, WalletEntryKindLabels } from './wallet';

describe('booking', () => {
  const ok = { spaceId: 's1', date: '2026-11-25', start: '18:00', payWith: 'wallet' };
  it('accepts a valid create input with units defaulting to 1', () => {
    expect(BookingCreateInput.parse(ok).units).toBe(1);
  });
  it('rejects bad input', () => {
    expect(() => BookingCreateInput.parse({ ...ok, units: 5 })).toThrow();
    expect(() => BookingCreateInput.parse({ ...ok, units: 0 })).toThrow();
    expect(() => BookingCreateInput.parse({ ...ok, date: '2026-13-40' })).toThrow();
    expect(() => BookingCreateInput.parse({ ...ok, date: '25-11-2026' })).toThrow();
    expect(() => BookingCreateInput.parse({ ...ok, start: '25:00' })).toThrow();
    expect(() => BookingCreateInput.parse({ ...ok, payWith: 'cash' })).toThrow();
  });
  it('limits the cancel reason', () => {
    expect(BookingCancelInput.parse({})).toEqual({});
    expect(() => BookingCancelInput.parse({ reason: 'x'.repeat(201) })).toThrow();
  });
  it('builds slot keys', () => {
    expect(slotKey('s1', '2026-11-25', '18:00')).toBe('s1|2026-11-25|18:00');
  });
  it('has the space booking payment purpose', () => {
    expect(PaymentPurpose.SpaceBooking).toBe('space_booking');
  });
  it('has wallet kinds with labels for bookings', () => {
    expect(WalletEntryKind.SpaceBooking).toBe('space_booking');
    expect(WalletEntryKind.SpaceRefund).toBe('space_refund');
    expect(WalletEntryKindLabels.space_booking).toBeTruthy();
    expect(WalletEntryKindLabels.space_refund).toBeTruthy();
  });
});

describe('Persian and Arabic digits in booking dates and times', () => {
  it('are converted before validation', () => {
    const r = BookingCreateInput.parse({ spaceId: 'a', date: '۲۰۳۰-۰۱-۰۵', start: '١٠:٣٠', units: 1, payWith: 'wallet' });
    expect(r).toMatchObject({ date: '2030-01-05', start: '10:30' });
  });
});
