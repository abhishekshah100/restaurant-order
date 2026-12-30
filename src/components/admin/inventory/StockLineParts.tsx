'use client';

import type { ReactNode } from 'react';
import { useContent } from '@/api/hooks';
import { IconButton, Select } from '@/components/ui';
import { unitsLike } from '@/lib/inventory';
import type { Ingredient } from '@/types/inventory';
import { useInventoryText } from './useInventoryText';
import styles from './Inventory.module.css';

/* Pieces of the forms that list stock items: stock entry, sending stock, counting, buying. */

/** One item of the form: its number, and Remove (none for the only one). */
export function StockLine({
  number,
  onRemove,
  children,
}: {
  number: number;
  onRemove?: () => void;
  children: ReactNode;
}) {
  const t = useContent('common');
  return (
    <fieldset className={styles.line}>
      <div className={styles.lineHead}>
        <legend className={styles.label}>{t('adminInventory.entry.line', { number })}</legend>
        {onRemove && (
          <IconButton
            icon="trash"
            label={t('adminInventory.entry.removeLine')}
            onClick={onRemove}
          />
        )}
      </div>
      {children}
    </fieldset>
  );
}

/** Which item a line is for (searchable). */
export function IngredientSelect({
  id,
  choices,
  value,
  missing,
  onPick,
}: {
  id: string;
  choices: readonly Pick<Ingredient, 'id' | 'name'>[];
  value: string;
  /** None picked when saving: said under the box. */
  missing: boolean;
  onPick: (ingredientId: string) => void;
}) {
  const t = useContent('common');
  return (
    <Select
      id={id}
      searchable
      label={t('adminInventory.entry.ingredient')}
      value={value}
      error={missing ? t('adminInventory.entry.pick') : undefined}
      onChange={(event) => onPick(event.target.value)}
    >
      <option value="" disabled>
        {t('adminInventory.entry.pickPlaceholder')}
      </option>
      {choices.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </Select>
  );
}

/** What a quantity is typed in: the item's unit, another of its measure, or one of its packs. */
export function MeasureSelect({
  id,
  item,
  value,
  onChange,
}: {
  id: string;
  item: Pick<Ingredient, 'unit' | 'packs'>;
  /** A unit code, or "pack:<id>". */
  value: string;
  onChange: (measure: string) => void;
}) {
  const t = useContent('common');
  const text = useInventoryText();
  return (
    <Select
      id={id}
      label={t('adminInventory.entry.in')}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {unitsLike(item.unit).map((u) => (
        <option key={u} value={u}>
          {text.unit(u)}
        </option>
      ))}
      {item.packs.map((p) => (
        <option key={p.id} value={`pack:${p.id}`}>
          {t('adminInventory.packOption', {
            name: p.name,
            quantity: text.quantity(p.quantity, item.unit),
          })}
        </option>
      ))}
    </Select>
  );
}
