import { useContent } from '@/api/hooks';
import { IconButton, Input, Select } from '@/components/ui';
import { unitsLike } from '@/lib/inventory';
import type { Ingredient, InventoryUnit } from '@/types/inventory';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import type { Draft } from './recipeDraft';
import { useInventoryText } from './useInventoryText';
import styles from './Inventory.module.css';

/** One ingredient of a recipe: which, how much a portion uses, in what, and what that costs. */
export function RecipeLine({
  line: l,
  ingredients,
  problem,
  twice,
  cost,
  noPrice,
  onChange,
  onRemove,
}: {
  line: Draft;
  ingredients: readonly Ingredient[];
  /** What's missing, once saving was tried. */
  problem: 'ingredient' | 'quantity' | null | undefined;
  /** The same ingredient is on this part already. */
  twice: boolean;
  /** Its cost (minor units), where costs show and it's known. */
  cost: number | null;
  /** Its ingredient has no price yet. */
  noPrice: boolean;
  onChange: (change: Partial<Draft>) => void;
  onRemove: () => void;
}) {
  const t = useContent('common');
  const { money } = useAdminWorkspace();
  const text = useInventoryText();
  const ingredient: Ingredient | undefined = ingredients.find((i) => i.id === l.ingredientId);
  return (
    <div className={styles.ingredientLine}>
      <Select
        id={`recipe-${l.key}-ingredient`}
        searchable
        label={t('adminInventory.entry.ingredient')}
        value={l.ingredientId}
        error={
          problem === 'ingredient'
            ? t('adminInventory.entry.pick')
            : twice
              ? t('adminInventory.recipes.twice')
              : undefined
        }
        onChange={(event) => onChange({ ingredientId: event.target.value, unit: '' })}
      >
        <option value="" disabled>
          {t('adminInventory.entry.pickPlaceholder')}
        </option>
        {ingredients.map((i) => (
          <option key={i.id} value={i.id}>
            {i.name}
          </option>
        ))}
      </Select>
      <Input
        id={`recipe-${l.key}-quantity`}
        label={t('adminInventory.recipes.perPortion')}
        inputMode="decimal"
        autoComplete="off"
        value={l.quantity}
        hint={
          cost === null
            ? undefined
            : cost === 0 && noPrice
              ? t('adminInventory.recipes.noPrice')
              : money.formatMinor(Math.round(cost))
        }
        error={problem === 'quantity' ? t('adminInventory.entry.quantityError') : undefined}
        onChange={(event) => onChange({ quantity: event.target.value })}
      />
      {ingredient && (
        <Select
          id={`recipe-${l.key}-unit`}
          label={t('adminInventory.entry.in')}
          value={l.unit || ingredient.unit}
          onChange={(event) => onChange({ unit: event.target.value as InventoryUnit })}
        >
          {unitsLike(ingredient.unit).map((u) => (
            <option key={u} value={u}>
              {text.unit(u)}
            </option>
          ))}
        </Select>
      )}
      <IconButton icon="trash" label={t('adminInventory.recipes.removeLine')} onClick={onRemove} />
    </div>
  );
}
