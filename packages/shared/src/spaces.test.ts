import { BookingStatus, DEFAULT_SPACES_SETTINGS, SpacesSettingsPatch } from './spaces';

describe('spaces', () => {
  it('has the default rules', () => {
    expect(DEFAULT_SPACES_SETTINGS).toEqual({
      commissionPercent: 10,
      commissionBasis: 'final_price',
      allowCouponStacking: false,
      holdMinutes: 15,
      freeCancelHours: 24,
      ownerConfirmation: false,
    });
  });
  it('validates the patch', () => {
    expect(() => SpacesSettingsPatch.parse({ commissionPercent: 51 })).toThrow();
    expect(() => SpacesSettingsPatch.parse({ holdMinutes: 4 })).toThrow();
    expect(() => SpacesSettingsPatch.parse({ freeCancelHours: -1 })).toThrow();
    expect(() => SpacesSettingsPatch.parse({ unknown: 1 })).toThrow();
    expect(SpacesSettingsPatch.parse({})).toEqual({});
    expect(SpacesSettingsPatch.parse({ commissionPercent: 12 })).toEqual({ commissionPercent: 12 });
  });
  it('lists booking statuses in order', () => {
    expect(Object.values(BookingStatus)).toEqual(['pending', 'confirmed', 'rejected', 'cancelled', 'completed']);
  });
});
