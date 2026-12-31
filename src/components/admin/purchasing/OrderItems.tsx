import type { Dispatch, SetStateAction } from 'react';
import { useContent } from '@/api/hooks';
import { Input, SearchField } from '@/components/ui';
import { cx } from '@/lib/cx';
import { parseQuantity } from '@/lib/inventory';
import type { StockItem } from '@/types/inventory';
import type { SupplierItemView } from '@/types/purchasing';
import { Qty } from './Qty';
import { usePurchasingText } from './usePurchasingText';
import styles from './Purchasing.module.css';

/**
 * The supplier's items, what's low first: what's in stock, the pack, the last price, how many
 * the app suggests, and how many to order.
 */
export function OrderItems({
  catalog,
  stock,
  suggested,
  search,
  onSearch,
  qty,
  onQty: setQty,
  prices,
  onPrices: setPrices,
  priceOf,
  showPrices: more,
}: {
  catalog: readonly SupplierItemView[];
  /** What's in stock (undefined: not theirs to see, or not read yet). */
  stock: readonly StockItem[] | undefined;
  /** How many packs of what's low, by ingredient. */
  suggested: ReadonlyMap<string, number>;
  search: string;
  onSearch: (search: string) => void;
  qty: Record<string, string>;
  onQty: Dispatch<SetStateAction<Record<string, string>>>;
  prices: Record<string, string>;
  onPrices: Dispatch<SetStateAction<Record<string, string>>>;
  /** An item's price: typed, else the last one. */
  priceOf: (item: SupplierItemView) => number | null;
  showPrices: boolean;
}) {
  const t = useContent('common');
  const text = usePurchasingText();
  const levels = new Map(stock?.map((s) => [s.ingredientId, s]));
  const q = search.trim().toLowerCase();
  // What's low first, then by name.
  const rows = [...catalog]
    .filter((i) => !q || i.name.toLowerCase().includes(q))
    .sort(
      (a, b) =>
        Number(suggested.has(b.ingredientId)) - Number(suggested.has(a.ingredientId)) ||
        a.name.localeCompare(b.name),
    );
  return (
    <>
      {catalog.length > 6 && (
        <SearchField
          value={search}
          onChange={onSearch}
          label={t('adminPurchasing.orders.searchItems')}
          placeholder={t('adminPurchasing.orders.searchItems')}
        />
      )}
      <ul className={styles.items}>
        {rows.map((item) => {
          const level = levels.get(item.ingredientId);
          const want = suggested.get(item.ingredientId);
          const price = priceOf(item);
          const n = parseQuantity(qty[item.ingredientId] ?? '') ?? 0;
          return (
            <li key={item.ingredientId} className={cx(styles.item, n > 0 && styles.itemOn)}>
              <span className={styles.itemText}>
                <span className={styles.itemName}>
                  {item.name}
                  {want !== undefined && (
                    <span className={styles.lowBadge}>{t('adminPurchasing.orders.low')}</span>
                  )}
                </span>
                <span className={styles.itemMeta}>
                  {[
                    !(item.pack.size === 1 && item.pack.name === item.pack.unit) &&
                      text.pack(item.pack),
                    price !== null && text.perPack(price, item.pack),
                    level &&
                      t('adminPurchasing.orders.inStock', {
                        quantity: text.quantity(level.onHand, level.unit),
                      }),
                    want !== undefined && t('adminPurchasing.orders.suggest', { count: want }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {more && (
                  <Input
                    id={`po-price-${item.ingredientId}`}
                    label={t('adminPurchasing.orders.price')}
                    inputMode="decimal"
                    className={styles.itemPrice}
                    value={
                      prices[item.ingredientId] ??
                      (item.price !== undefined ? String(item.price) : '')
                    }
                    onChange={(e) =>
                      setPrices((all) => ({ ...all, [item.ingredientId]: e.target.value }))
                    }
                  />
                )}
              </span>
              <Qty
                id={`po-qty-${item.ingredientId}`}
                label={t('adminPurchasing.orders.qtyLabel', { item: item.name })}
                less={t('adminPurchasing.orders.less', { item: item.name })}
                more={t('adminPurchasing.orders.moreOf', { item: item.name })}
                value={qty[item.ingredientId] ?? ''}
                onChange={(v) => setQty((all) => ({ ...all, [item.ingredientId]: v }))}
              />
            </li>
          );
        })}
      </ul>
    </>
  );
}
