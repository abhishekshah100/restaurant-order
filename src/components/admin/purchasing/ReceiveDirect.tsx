import type { ReactNode } from 'react';
import { useContent } from '@/api/hooks';
import { Button, Select } from '@/components/ui';
import { cx } from '@/lib/cx';
import { parseQuantity } from '@/lib/inventory';
import type { Ingredient } from '@/types/inventory';
import type { Supplier } from '@/types/purchasing';
import { NewIngredientButton } from '../inventory/NewIngredientButton';
import { IngredientSelect } from '../inventory/StockLineParts';
import { ExtraItem, PackSelect } from './ItemParts';
import { NewSupplierButton } from './NewSupplierButton';
import { Qty } from './Qty';
import { extraLine, listLine, type Line, type LineProblem } from './receiveLines';
import { usePurchasingText } from './usePurchasingText';
import styles from './Purchasing.module.css';

/** Bought without an order: the supplier, how many of each of their items came, anything else. */
export function ReceiveDirect({
  suppliers,
  supplier,
  ingredients,
  lines: shown,
  prices,
  tried,
  nothingCame,
  problemOf,
  detailsOf,
  onSupplier,
  onLines,
}: {
  suppliers: Supplier[];
  supplier: Supplier | undefined;
  ingredients: Ingredient[];
  lines: Line[];
  prices: boolean;
  tried: boolean;
  /** Saving was tried with nothing that came. */
  nothingCame: boolean;
  problemOf: (line: Line) => LineProblem | null;
  detailsOf: (line: Line) => ReactNode;
  onSupplier: (id: string) => void;
  onLines: (next: (lines: Line[]) => Line[]) => void;
}) {
  const t = useContent('common');
  const text = usePurchasingText();
  const catalog = supplier?.items ?? [];
  /** The line of an item on the supplier's list (one added by hand has no name). */
  const isListed = (l: Line, ingredientId: string) =>
    !l.orderLineId && l.ingredientId === ingredientId && l.name !== undefined;
  const extras = shown.filter((l) => !l.orderLineId && l.name === undefined);

  return (
    <section className={styles.editorBlock}>
      <Select
        id="grn-supplier"
        searchable
        label={t('adminPurchasing.receive.fromWho')}
        value={supplier?.id ?? ''}
        error={tried && !supplier ? t('adminPurchasing.orders.pickSupplier') : undefined}
        onChange={(event) => onSupplier(event.target.value)}
      >
        <option value="" disabled>
          {t('adminPurchasing.orders.pickSupplier')}
        </option>
        {suppliers.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
      <NewSupplierButton className={styles.addExtra} onAdded={(s) => onSupplier(s.id)} />
      {supplier && catalog.length > 0 && (
        <ul className={styles.items}>
          {catalog.map((item) => {
            const line = shown.find((l) => isListed(l, item.ingredientId));
            const n = line ? (parseQuantity(line.quantity) ?? 0) : 0;
            return (
              <li key={item.ingredientId} className={cx(styles.itemStack, n > 0 && styles.itemOn)}>
                <div className={styles.item}>
                  <span className={styles.itemText}>
                    <span className={styles.itemName}>{item.name}</span>
                    <span className={styles.itemMeta}>
                      {[
                        text.pack(item.pack),
                        prices && item.price !== undefined && text.perPack(item.price, item.pack),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <Qty
                    id={`grn-qty-${item.ingredientId}`}
                    label={t('adminPurchasing.receive.cameOf', { item: item.name })}
                    less={t('adminPurchasing.orders.less', { item: item.name })}
                    more={t('adminPurchasing.orders.moreOf', { item: item.name })}
                    value={line?.quantity ?? ''}
                    onChange={(v) =>
                      onLines((all) =>
                        all.some((l) => isListed(l, item.ingredientId))
                          ? all.map((l) =>
                              isListed(l, item.ingredientId) ? { ...l, quantity: v } : l,
                            )
                          : [...all, listLine(item, v)],
                      )
                    }
                  />
                </div>
                {line && n > 0 && detailsOf(line)}
              </li>
            );
          })}
        </ul>
      )}
      {supplier &&
        extras.map((l) => {
          const change = (part: Partial<Line>) =>
            onLines((all) => all.map((x) => (x.key === l.key ? { ...x, ...part } : x)));
          const ingredient = ingredients.find((i) => i.id === l.ingredientId);
          return (
            <ExtraItem
              key={l.key}
              onRemove={() => onLines((all) => all.filter((x) => x.key !== l.key))}
            >
              <div className={styles.extraRow}>
                <IngredientSelect
                  id={`grn-${l.key}-i`}
                  choices={ingredients}
                  value={l.ingredientId}
                  missing={problemOf(l) === 'ingredient'}
                  onPick={(ingredientId) => change({ ingredientId, measure: '' })}
                />
                {ingredient && (
                  <PackSelect
                    id={`grn-${l.key}-m`}
                    label={t('adminPurchasing.orders.pack')}
                    item={ingredient}
                    value={l.measure}
                    onChange={(measure) => change({ measure })}
                  />
                )}
              </div>
              {detailsOf(l)}
            </ExtraItem>
          );
        })}
      {supplier && (
        <Button
          variant="ghost"
          size="sm"
          iconStart="plus"
          className={styles.addExtra}
          onClick={() => onLines((all) => [...all, extraLine()])}
        >
          {catalog.length > 0
            ? t('adminPurchasing.orders.addExtra')
            : t('adminPurchasing.receive.addItem')}
        </Button>
      )}
      {supplier && (
        <NewIngredientButton
          className={styles.addExtra}
          onAdded={(i) => onLines((all) => [...all, extraLine(i.id)])}
        />
      )}
      {nothingCame && supplier && (
        <p className={styles.error} role="alert">
          {t('adminPurchasing.receive.nothingCame')}
        </p>
      )}
    </section>
  );
}
