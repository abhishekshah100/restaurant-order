'use client';

import type { ReactNode } from 'react';
import { useContent } from '@/api/hooks';
import { IconButton, Select } from '@/components/ui';
import { unitsLike } from '@/lib/inventory';
import type { Ingredient } from '@/types/inventory';
import type { PackView } from '@/types/purchasing';
import { usePurchasingText } from './usePurchasingText';
import styles from './Purchasing.module.css';

/* Pieces of the buying forms: an order, a delivery, what a supplier sells. */

/** Something not on the supplier's list, added by hand, with Remove. */
export function ExtraItem({ onRemove, children }: { onRemove: () => void; children: ReactNode }) {
  const t = useContent('common');
  return (
    <fieldset className={styles.extra}>
      <div className={styles.blockHead}>
        <legend className={styles.extraTitle}>{t('adminPurchasing.orders.extraTitle')}</legend>
        <IconButton
          icon="trash"
          size="sm"
          label={t('adminInventory.entry.removeLine')}
          onClick={onRemove}
        />
      </div>
      {children}
    </fieldset>
  );
}

/** What an item is bought in: its unit, one of its packs, or another unit of its measure. */
export function PackSelect({
  id,
  label,
  item,
  value,
  kept,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  item: Pick<Ingredient, 'unit' | 'packs'>;
  /** "pack:<id>", a unit, or "" for the first choice: the item's unit, or `kept`. */
  value: string;
  /** The pack the supplier has it in already. */
  kept?: PackView;
  disabled?: boolean;
  onChange: (measure: string) => void;
}) {
  const text = usePurchasingText();
  return (
    <Select
      id={id}
      label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{kept ? text.pack(kept) : text.unit(item.unit)}</option>
      {item.packs.map((p) => (
        <option key={p.id} value={`pack:${p.id}`}>
          {text.pack({ name: p.name, size: p.quantity, unit: item.unit })}
        </option>
      ))}
      {unitsLike(item.unit)
        .filter((u) => kept !== undefined || u !== item.unit)
        .map((u) => (
          <option key={u} value={u}>
            {text.unit(u)}
          </option>
        ))}
    </Select>
  );
}
