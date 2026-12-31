import type { Dispatch, SetStateAction } from 'react';
import { useContent, useSuppliers } from '@/api/hooks';
import { Button, Icon, IconButton, Input, SearchField } from '@/components/ui';
import { parseCost } from '@/lib/inventory';
import type { SupplierItemDraft } from '@/lib/purchasingFlow';
import type { Ingredient } from '@/types/inventory';
import type { Supplier } from '@/types/purchasing';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { PackSelect } from './ItemParts';
import styles from './Purchasing.module.css';

/** One of their items being typed. */
export interface ItemDraft extends SupplierItemDraft {
  key: number;
}

export const priceBad = (i: ItemDraft) => parseCost(i.price) === null;

/** What they sell: each item's pack, price and whether they're the one to buy it from. */
export function SupplierItems({
  supplier,
  manage,
  ingredients,
  items,
  onItems: setItemDrafts,
  search,
  onSearch,
  tried,
  onAdd,
}: {
  supplier: Supplier;
  /** May change it. */
  manage: boolean;
  ingredients: readonly Ingredient[];
  items: ItemDraft[];
  onItems: Dispatch<SetStateAction<ItemDraft[]>>;
  search: string;
  onSearch: (search: string) => void;
  /** Save was tried: a wrong price says so. */
  tried: boolean;
  /** Add from my ingredients. */
  onAdd: () => void;
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  // Starring this supplier for an item takes the star from another: say whose.
  const others = (useSuppliers(branch.id).data?.suppliers ?? []).filter(
    (s) => s.id !== supplier.id,
  );
  const starredElsewhere = (ingredientId: string) =>
    others.find((s) => s.items.some((i) => i.ingredientId === ingredientId && i.preferred));
  const byId = new Map(ingredients.map((i) => [i.id, i]));
  const q = search.trim().toLowerCase();
  const shownItems = items.filter(
    (i) => !q || (byId.get(i.ingredientId)?.name ?? '').toLowerCase().includes(q),
  );
  return (
    <section className={styles.editorBlock}>
      <p className={styles.muted}>{t('adminPurchasing.suppliers.itemsHint')}</p>
      {items.length > 6 && (
        <SearchField
          value={search}
          onChange={onSearch}
          label={t('adminPurchasing.orders.searchItems')}
          placeholder={t('adminPurchasing.orders.searchItems')}
        />
      )}
      {items.length === 0 ? (
        <div className={styles.empty}>
          <Icon name="list" size="md" />
          <p>{t('adminPurchasing.suppliers.noItems')}</p>
        </div>
      ) : (
        <ul className={styles.items}>
          {shownItems.map((item) => {
            const ingredient = byId.get(item.ingredientId);
            const current = supplier.items.find((i) => i.ingredientId === item.ingredientId);
            const replaces =
              item.preferred && !current?.preferred
                ? starredElsewhere(item.ingredientId)
                : undefined;
            const update = (change: Partial<ItemDraft>) =>
              setItemDrafts((all) =>
                all.map((i) => (i.key === item.key ? { ...i, ...change } : i)),
              );
            return (
              <li key={item.key} className={styles.supplierItem}>
                <span className={styles.supplierItemName}>
                  <button
                    type="button"
                    className={styles.star}
                    aria-pressed={item.preferred}
                    aria-label={t('adminPurchasing.suppliers.preferredFor', {
                      item: ingredient?.name ?? '',
                    })}
                    title={t('adminPurchasing.suppliers.preferred')}
                    disabled={!manage}
                    onClick={() => update({ preferred: !item.preferred })}
                  >
                    <Icon name={item.preferred ? 'starfill' : 'star'} size="sm" />
                  </button>
                  <span className={styles.itemName}>
                    {ingredient?.name ?? '—'}
                    {replaces && (
                      <span className={styles.replaces}>
                        {t('adminPurchasing.suppliers.replaces', { name: replaces.name })}
                      </span>
                    )}
                  </span>
                </span>
                {ingredient && (
                  <PackSelect
                    id={`item-${item.key}-pack`}
                    label={t('adminPurchasing.suppliers.comesIn')}
                    item={ingredient}
                    value={item.measure}
                    kept={current?.pack}
                    disabled={!manage}
                    onChange={(measure) => update({ measure })}
                  />
                )}
                <Input
                  id={`item-${item.key}-price`}
                  label={t('adminPurchasing.suppliers.price')}
                  inputMode="decimal"
                  value={item.price}
                  disabled={!manage}
                  error={
                    tried && priceBad(item) ? t('adminPurchasing.suppliers.priceError') : undefined
                  }
                  onChange={(event) => update({ price: event.target.value })}
                />
                {manage && (
                  <IconButton
                    icon="trash"
                    size="sm"
                    label={t('adminInventory.recipes.removeLine')}
                    onClick={() => setItemDrafts((all) => all.filter((i) => i.key !== item.key))}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {manage && (
        <Button variant="secondary" iconStart="plus" className={styles.addExtra} onClick={onAdd}>
          {t('adminPurchasing.suppliers.addFromIngredients')}
        </Button>
      )}
    </section>
  );
}
