import type { Dispatch, SetStateAction } from 'react';
import { useContent } from '@/api/hooks';
import { Input } from '@/components/ui';
import type { Ingredient } from '@/types/inventory';
import { IngredientSelect } from '../inventory/StockLineParts';
import { ExtraItem, PackSelect } from './ItemParts';
import { extraProblem, type Extra } from './extraItems';
import styles from './Purchasing.module.css';

/** Items added by hand: not on the supplier's list. */
export function OrderExtras({
  extras,
  onExtras: setExtras,
  problems,
  ingredients,
  inCatalog,
}: {
  extras: Extra[];
  onExtras: Dispatch<SetStateAction<Extra[]>>;
  /** What's wrong with each, once saving was tried. */
  problems: ReturnType<typeof extraProblem>[] | null;
  ingredients: readonly Ingredient[];
  /** On the supplier's own list, so not offered here. */
  inCatalog: ReadonlySet<string>;
}) {
  const t = useContent('common');
  const byId = new Map(ingredients.map((i) => [i.id, i]));
  return extras.map((extra, index) => {
    const ingredient = byId.get(extra.ingredientId);
    const problem = problems?.[index];
    const update = (change: Partial<Extra>) =>
      setExtras((all) => all.map((e) => (e.key === extra.key ? { ...e, ...change } : e)));
    return (
      <ExtraItem
        key={extra.key}
        onRemove={() => setExtras((all) => all.filter((e) => e.key !== extra.key))}
      >
        <IngredientSelect
          id={`po-x-${extra.key}`}
          choices={ingredients.filter((i) => !inCatalog.has(i.id) || i.id === extra.ingredientId)}
          value={extra.ingredientId}
          missing={problem === 'ingredient'}
          onPick={(ingredientId) => update({ ingredientId, measure: '' })}
        />
        <div className={styles.extraRow}>
          <Input
            id={`po-x-${extra.key}-q`}
            label={t('adminPurchasing.orders.packs')}
            inputMode="decimal"
            value={extra.quantity}
            error={problem === 'quantity' ? t('adminInventory.entry.quantityError') : undefined}
            onChange={(e) => update({ quantity: e.target.value })}
          />
          {ingredient && (
            <PackSelect
              id={`po-x-${extra.key}-m`}
              label={t('adminPurchasing.orders.pack')}
              item={ingredient}
              value={extra.measure}
              onChange={(measure) => update({ measure })}
            />
          )}
          <Input
            id={`po-x-${extra.key}-p`}
            label={t('adminPurchasing.orders.price')}
            optional
            inputMode="decimal"
            value={extra.price}
            error={problem === 'price' ? t('adminInventory.entry.costError') : undefined}
            onChange={(e) => update({ price: e.target.value })}
          />
        </div>
      </ExtraItem>
    );
  });
}
