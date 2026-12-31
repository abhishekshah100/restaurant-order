import { useContent } from '@/api/hooks';
import { quantityText } from '@/lib/inventory';
import type { InventoryUnit, RecipePart, RecipeResponse } from '@/types/inventory';
import { draftKey } from './draftKey';

/** A line of the recipe being edited. */
export interface Draft {
  key: number;
  part: RecipePart;
  code: string;
  choice: string;
  ingredientId: string;
  quantity: string;
  unit: InventoryUnit | '';
}

/** A part of the dish whose lines are edited together. */
export interface Section {
  id: string;
  part: RecipePart;
  code: string;
  choice: string;
  title: string;
  hint?: string;
  /** A size: it can use the dish's recipe or its own. */
  size?: { price: number };
}

const sectionId = (part: string, code = '', choice = '') => `${part}|${code}|${choice}`;

/** The saved recipe as editable lines (lines whose part is gone are left out: they'd be refused). */
export const draftsOf = (recipe: RecipeResponse): Draft[] =>
  recipe.lines
    .filter((l) => !l.unknown)
    .map((l) => ({
      key: draftKey(),
      part: l.part,
      code: l.code ?? '',
      choice: l.choice ?? '',
      ingredientId: l.ingredientId,
      quantity: quantityText(l.quantity),
      unit: l.unit,
    }));

/** The parts of a dish that can have lines: the dish, its sizes, add-ons, options, leave-outs. */
export function sectionsOf(
  recipe: RecipeResponse,
  t: ReturnType<typeof useContent<'common'>>,
): Section[] {
  const { dish } = recipe;
  return [
    {
      id: sectionId('dish'),
      part: 'dish',
      code: '',
      choice: '',
      title: t('adminInventory.recipes.every'),
      hint: dish.sizes.length > 0 ? t('adminInventory.recipes.everySizes') : undefined,
    },
    ...dish.sizes.map((s) => ({
      id: sectionId('size', s.code),
      part: 'size' as const,
      code: s.code,
      choice: '',
      title: t('adminInventory.recipes.size', { name: s.name }),
      size: { price: s.price },
    })),
    ...dish.addOns.map((a) => ({
      id: sectionId('addon', a.code),
      part: 'addon' as const,
      code: a.code,
      choice: '',
      title: t('adminInventory.recipes.addOn', { name: a.name }),
    })),
    ...dish.options.flatMap((g) =>
      g.choices.map((c) => ({
        id: sectionId('choice', g.code, c.name),
        part: 'choice' as const,
        code: g.code,
        choice: c.name,
        title: t('adminInventory.recipes.choice', { group: g.name, name: c.name }),
      })),
    ),
    ...dish.removables.map((r) => ({
      id: sectionId('removal', r.code),
      part: 'removal' as const,
      code: r.code,
      choice: '',
      title: t('adminInventory.recipes.removal', { name: r.name }),
      hint: t('adminInventory.recipes.removalHint'),
    })),
  ];
}

/** Lines from a template or another dish, as this part's own. */
export const asDrafts = (
  section: { part: RecipePart; code: string },
  ls: readonly { ingredientId: string; quantity: number; unit?: InventoryUnit | '' }[],
): Draft[] =>
  ls.map((l) => ({
    key: draftKey(),
    part: section.part,
    code: section.code,
    choice: '',
    ingredientId: l.ingredientId,
    quantity: quantityText(l.quantity),
    unit: l.unit ?? '',
  }));
