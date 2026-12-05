import { beforeEach, describe, expect, it } from 'vitest';
import { captureStoreRef, storeRef } from './ref';

describe('store link', () => {
  beforeEach(() => localStorage.clear());
  it('keeps a coach code for seven days and ignores junk', () => {
    captureStoreRef('?ref=abc', 0);
    expect(storeRef(0)).toBeUndefined();
    captureStoreRef('?ref=4218', 0);
    captureStoreRef('', 1);
    expect(storeRef(6 * 86_400_000)).toBe('4218');
    expect(storeRef(8 * 86_400_000)).toBeUndefined();
  });
});
