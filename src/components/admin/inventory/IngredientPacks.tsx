import type { Dispatch, SetStateAction } from 'react';
import { useContent } from '@/api/hooks';
import { Button, IconButton, Input } from '@/components/ui';
import type { InventoryUnit } from '@/types/inventory';
import { draftKey } from './draftKey';
import { useInventoryText } from './useInventoryText';
import styles from './Inventory.module.css';

/** A pack being typed. */
export interface PackDraft {
  key: number;
  name: string;
  quantity: string;
}

/** The packs an ingredient comes in: each one's name and how much it holds. */
export function IngredientPacks({
  packs,
  rows,
  onPacks: setPacks,
  unit,
  tried,
}: {
  packs: PackDraft[];
  /** The packs as read, in the same order. */
  rows: { name: string; quantity: number | null }[];
  onPacks: Dispatch<SetStateAction<PackDraft[]>>;
  unit: InventoryUnit;
  /** Save was tried: what's missing says so. */
  tried: boolean;
}) {
  const t = useContent('common');
  const text = useInventoryText();
  return (
    <section className={styles.block} aria-labelledby="ingredient-packs">
      <h3 id="ingredient-packs" className={styles.blockTitle}>
        {t('adminInventory.ingredients.packs')}
      </h3>
      <p className={styles.muted}>{t('adminInventory.ingredients.packsHint')}</p>
      {packs.map((pack, index) => {
        const row = rows[index];
        return (
          <div key={pack.key} className={styles.ingredientLine}>
            <Input
              id={`pack-${pack.key}-name`}
              label={t('adminInventory.ingredients.packName')}
              placeholder={t('adminInventory.ingredients.packNamePlaceholder')}
              maxLength={30}
              value={pack.name}
              error={tried && !row?.name ? t('adminInventory.ingredients.nameRequired') : undefined}
              onChange={(event) =>
                setPacks((all) =>
                  all.map((p) => (p.key === pack.key ? { ...p, name: event.target.value } : p)),
                )
              }
            />
            <Input
              id={`pack-${pack.key}-quantity`}
              label={t('adminInventory.ingredients.packHolds', { unit: text.unit(unit) })}
              inputMode="decimal"
              value={pack.quantity}
              error={
                tried && !(row?.quantity && row.quantity > 0)
                  ? t('adminInventory.entry.quantityError')
                  : undefined
              }
              onChange={(event) =>
                setPacks((all) =>
                  all.map((p) => (p.key === pack.key ? { ...p, quantity: event.target.value } : p)),
                )
              }
            />
            <IconButton
              icon="trash"
              label={t('adminInventory.ingredients.removePack')}
              onClick={() => setPacks((all) => all.filter((p) => p.key !== pack.key))}
            />
          </div>
        );
      })}
      {packs.length < 10 && (
        <Button
          variant="ghost"
          iconStart="plus"
          onClick={() => setPacks((all) => [...all, { key: draftKey(), name: '', quantity: '' }])}
        >
          {t('adminInventory.ingredients.addPack')}
        </Button>
      )}
    </section>
  );
}
