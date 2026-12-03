import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { DishVegMark } from '@/components/ui';
import { dishForm, dishInputOf } from '@/lib/adminMenu';
import { DEFAULT_FILTERS, applyFilters } from '@/lib/menu';
import { isMixedVeg, lineVeg, vegMarksOf } from '@/lib/vegMarks';
import type { Dish } from '@/types/menu';
import { ApiTestProvider, testMenu } from '../apiState';

/*
 * A veg mark per variant ("Clear Soup": Veg / Chicken as one dish): a mixed dish shows both
 * marks, is in both filters, each line takes its choice's mark, and the editor sends each size's.
 */

const menu = testMenu('blr-indiranagar');
const tikka = menu.getDish('paneer-tikka') as Dish;
const variants = tikka.variants ?? [];
// The same dish with its second size non-veg.
const mixed: Dish = {
  ...tikka,
  variants: variants.map((v, i) => (i === 1 ? { ...v, veg: false } : v)),
};

describe('veg marks per variant', () => {
  it('reads one mark, or both for a mixed dish', () => {
    expect(variants.length).toBeGreaterThan(1);
    expect(vegMarksOf(tikka)).toEqual({ veg: true, nonVeg: false });
    expect(isMixedVeg(tikka)).toBe(false);
    expect(vegMarksOf(mixed)).toEqual({ veg: true, nonVeg: true });
    expect(isMixedVeg(mixed)).toBe(true);
    // All sizes non-veg: the dish reads non-veg only.
    const allNonVeg = { ...tikka, variants: variants.map((v) => ({ ...v, veg: false })) };
    expect(vegMarksOf(allNonVeg)).toEqual({ veg: false, nonVeg: true });
  });

  it("gives each line its choice's mark, else the dish's", () => {
    expect(lineVeg(mixed, variants[0]?.id)).toBe(true);
    expect(lineVeg(mixed, variants[1]?.id)).toBe(false);
    expect(lineVeg(mixed, undefined)).toBe(true);
    expect(lineVeg({ veg: false }, 'any')).toBe(false);
  });

  it('puts a mixed dish under both Veg and Non-veg', () => {
    const { priceFilter } = menu;
    const under = (diet: 'veg' | 'nonveg', dish: Dish) =>
      applyFilters([dish], { ...DEFAULT_FILTERS, diet }, priceFilter).length === 1;
    expect(under('veg', mixed)).toBe(true);
    expect(under('nonveg', mixed)).toBe(true);
    expect(under('veg', tikka)).toBe(true);
    expect(under('nonveg', tikka)).toBe(false);
  });

  it('shows both marks for a mixed dish, read as one label', async () => {
    const both = render(
      <ApiTestProvider>
        <DishVegMark dish={mixed} />
      </ApiTestProvider>,
    );
    expect(await both.findByRole('img', { name: 'Veg and non-veg choices' })).toBeTruthy();
    both.unmount();
    const one = render(
      <ApiTestProvider>
        <DishVegMark dish={tikka} />
      </ApiTestProvider>,
    );
    expect(await one.findAllByRole('img')).toHaveLength(1);
    expect(one.queryByRole('img', { name: 'Veg and non-veg choices' })).toBeNull();
  });

  it("the editor loads each size's mark and sends every size's, worked out", () => {
    const form = dishForm(mixed, 'starters');
    expect(form.sizes.map((s) => s.veg)).toEqual([null, false]);
    const input = dishInputOf(form);
    expect(input.variants?.map((v) => v.veg)).toEqual([true, false]);
    // Turning the dish non-veg: the size that followed it follows; the one set stays.
    const nonVeg = dishInputOf({ ...form, veg: false });
    expect(nonVeg.variants?.map((v) => v.veg)).toEqual([false, false]);
  });
});
