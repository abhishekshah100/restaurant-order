import { describe, expect, it } from 'vitest';
import { autoReason } from '@/components/admin/inventory/StockEntryDialog';
import type { Ingredient } from '@/types/inventory';

/*
 * Correct stock: the reason is picked from which way the number moves, so typing what was
 * counted and saving is enough (it can still be changed by hand).
 */

const paneer: Ingredient = {
  id: 'paneer',
  name: 'Paneer',
  categoryId: null,
  unit: 'kg',
  packs: [{ id: 'block', name: 'Block', quantity: 0.5 }],
  tracked: true,
};

const line = (quantity: string, more: { mode?: 'count' | 'add' | 'remove'; measure?: string }) =>
  ({
    key: 1,
    ingredientId: 'paneer',
    quantity,
    measure: more.measure ?? '',
    cost: '',
    mode: more.mode ?? 'count',
    reason: null,
    note: '',
  }) as Parameters<typeof autoReason>[0];

describe('the reason a stock correction is saved with', () => {
  it('says found more when the count is above the books, missing when below', () => {
    expect(autoReason(line('3', {}), paneer, 2)).toBe('found');
    expect(autoReason(line('1.5', {}), paneer, 2)).toBe('missing');
    expect(autoReason(line('2', {}), paneer, 2)).toBe('correction');
  });

  it('compares in the item’s own unit, whatever it was counted in', () => {
    expect(autoReason(line('2500', { measure: 'g' }), paneer, 2)).toBe('found');
    expect(autoReason(line('3', { measure: 'pack:block' }), paneer, 2)).toBe('missing');
  });

  it('follows Add and Take away, and says a typing mistake when the stock is not known', () => {
    expect(autoReason(line('1', { mode: 'add' }), paneer, 2)).toBe('found');
    expect(autoReason(line('1', { mode: 'remove' }), paneer, 2)).toBe('missing');
    expect(autoReason(line('1', {}), paneer, undefined)).toBe('correction');
  });
});
