import { describe, expect, it } from 'vitest';
import { advanceAmount } from '@/components/admin/reservations/AdvanceFields';

describe('advanceAmount', () => {
  it('reads an empty box as no advance', () => {
    expect(advanceAmount({ amountText: '', method: 'cash' })).toBe(0);
    expect(advanceAmount({ amountText: '   ', method: 'cash' })).toBe(0);
  });

  it('reads a typed amount', () => {
    expect(advanceAmount({ amountText: '500', method: 'cash' })).toBe(500);
  });

  it('refuses zero, negative and non-numbers', () => {
    expect(advanceAmount({ amountText: '0', method: 'cash' })).toBeNull();
    expect(advanceAmount({ amountText: '-5', method: 'cash' })).toBeNull();
    expect(advanceAmount({ amountText: 'abc', method: 'cash' })).toBeNull();
  });
});
