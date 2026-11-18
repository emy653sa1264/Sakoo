import { describe, expect, it } from 'vitest';
import { SpaceInput, SpaceSearchQuery } from './space-input';

const base = {
  name: 'سالن تاتامی',
  sportId: 's1',
  address: 'شیراز، معالی‌آباد',
  provinceId: 'p1',
  cityId: 'c1',
  imageFileIds: ['f1'],
  equipment: ['تاتامی'],
  capacity: 10,
  pricingType: 'hourly',
  basePrice: 200000,
  schedule: [{ day: 0, start: '08:00', end: '10:00' }],
};

describe('SpaceInput', () => {
  it('parses valid input', () => {
    expect(SpaceInput.parse(base).name).toBe('سالن تاتامی');
  });
  it('rejects overlapping windows on the same day', () => {
    expect(() => SpaceInput.parse({ ...base, schedule: [{ day: 0, start: '08:00', end: '10:00' }, { day: 0, start: '09:00', end: '11:00' }] })).toThrow();
  });
  it('allows adjacent windows and same times on other days', () => {
    expect(() => SpaceInput.parse({ ...base, schedule: [{ day: 0, start: '08:00', end: '10:00' }, { day: 0, start: '10:00', end: '11:00' }, { day: 1, start: '08:00', end: '10:00' }] })).not.toThrow();
  });
  it('rejects end <= start', () => {
    expect(() => SpaceInput.parse({ ...base, schedule: [{ day: 0, start: '10:00', end: '10:00' }] })).toThrow();
    expect(() => SpaceInput.parse({ ...base, schedule: [{ day: 0, start: '11:00', end: '10:00' }] })).toThrow();
  });
  it('rejects day 7', () => {
    expect(() => SpaceInput.parse({ ...base, schedule: [{ day: 7, start: '08:00', end: '10:00' }] })).toThrow();
  });
  it('rejects low price, empty images, bad capacity, empty schedule', () => {
    expect(() => SpaceInput.parse({ ...base, basePrice: 500 })).toThrow();
    expect(() => SpaceInput.parse({ ...base, imageFileIds: [] })).toThrow();
    expect(() => SpaceInput.parse({ ...base, capacity: 0 })).toThrow();
    expect(() => SpaceInput.parse({ ...base, schedule: [] })).toThrow();
  });
});

describe('SpaceSearchQuery', () => {
  it('defaults paging', () => {
    expect(SpaceSearchQuery.parse({})).toMatchObject({ page: 1, pageSize: 12 });
  });
  it('coerces strings and caps pageSize', () => {
    expect(SpaceSearchQuery.parse({ page: '2', day: '3' })).toMatchObject({ page: 2, day: 3 });
    expect(() => SpaceSearchQuery.parse({ pageSize: 100 })).toThrow();
  });
});
