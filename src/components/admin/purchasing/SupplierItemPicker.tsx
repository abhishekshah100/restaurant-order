import type { Dispatch, SetStateAction } from 'react';
import { useContent } from '@/api/hooks';
import { SearchField } from '@/components/ui';
import { cx } from '@/lib/cx';
import type { Ingredient } from '@/types/inventory';
import { usePurchasingText } from './usePurchasingText';
import styles from './Purchasing.module.css';

/** "Add from my ingredients": the ones they don't sell yet, several ticked at once. */
export function SupplierItemPicker({
  ingredients,
  listed,
  search,
  onSearch,
  picked,
  onPicked,
}: {
  ingredients: readonly Ingredient[];
  /** Already on their list. */
  listed: ReadonlySet<string>;
  search: string;
  onSearch: (search: string) => void;
  picked: ReadonlySet<string>;
  onPicked: Dispatch<SetStateAction<Set<string>>>;
}) {
  const t = useContent('common');
  const text = usePurchasingText();
  const pq = search.trim().toLowerCase();
  const addable = ingredients.filter(
    (i) => !listed.has(i.id) && (!pq || i.name.toLowerCase().includes(pq)),
  );
  return (
    <section className={styles.editorBlock}>
      <span className={styles.blockTitle}>{t('adminPurchasing.suppliers.pickTitle')}</span>
      <SearchField
        value={search}
        onChange={onSearch}
        label={t('adminPurchasing.suppliers.searchIngredients')}
        placeholder={t('adminPurchasing.suppliers.searchIngredients')}
      />
      {addable.length === 0 ? (
        <p className={styles.note}>{t('adminPurchasing.suppliers.nothingToAdd')}</p>
      ) : (
        <ul className={styles.items}>
          {addable.map((i) => {
            const on = picked.has(i.id);
            return (
              <li key={i.id} className={cx(styles.item, on && styles.itemOn)}>
                <label className={styles.pickRow}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      onPicked((all) => {
                        const next = new Set(all);
                        if (next.has(i.id)) next.delete(i.id);
                        else next.add(i.id);
                        return next;
                      })
                    }
                  />
                  <span className={styles.itemName}>{i.name}</span>
                  <span className={styles.itemMeta}>{text.unit(i.unit)}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
