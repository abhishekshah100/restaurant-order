import type { Dispatch, SetStateAction } from 'react';
import { useContent } from '@/api/hooks';
import { Button, IconButton, Input, Select } from '@/components/ui';
import { unitsLike } from '@/lib/inventory';
import type { Ingredient, InventoryUnit } from '@/types/inventory';
import { draftKey } from './draftKey';
import { useInventoryText } from './useInventoryText';
import styles from './Inventory.module.css';

/** An ingredient a batch uses, being typed. */
export interface InputDraft {
  key: number;
  ingredientId: string;
  quantity: string;
  unit: InventoryUnit | '';
}

/** Made here in batches: how much a batch makes, and what it uses. */
export function IngredientPrep({
  on: prepOn,
  onToggle: setPrepOn,
  unit,
  batch,
  batchWrong,
  onBatch: setBatch,
  inputs,
  rows,
  onInputs: setInputs,
  raw,
  ingredients,
  tried,
}: {
  on: boolean;
  onToggle: (on: boolean) => void;
  unit: InventoryUnit;
  batch: string;
  batchWrong: boolean;
  onBatch: (quantity: string) => void;
  inputs: InputDraft[];
  /** The inputs' quantities as read, in the same order. */
  rows: { value: number | null }[];
  onInputs: Dispatch<SetStateAction<InputDraft[]>>;
  /** What a batch can use: bought ingredients. */
  raw: readonly Ingredient[];
  ingredients: readonly Ingredient[];
  /** Save was tried: what's missing says so. */
  tried: boolean;
}) {
  const t = useContent('common');
  const text = useInventoryText();
  return (
    <section className={styles.block} aria-labelledby="ingredient-prep">
      <h3 id="ingredient-prep" className={styles.blockTitle}>
        {t('adminInventory.prep.title')}
      </h3>
      <label className={styles.actions}>
        <input
          type="checkbox"
          checked={prepOn}
          onChange={(event) => setPrepOn(event.target.checked)}
        />
        <span>{t('adminInventory.prep.toggle')}</span>
      </label>
      <p className={styles.muted}>{t('adminInventory.prep.hint')}</p>
      {prepOn && (
        <>
          <Input
            id="prep-batch"
            label={t('adminInventory.prep.batch', { unit: text.unit(unit) })}
            inputMode="decimal"
            value={batch}
            error={batchWrong ? t('adminInventory.entry.quantityError') : undefined}
            onChange={(event) => setBatch(event.target.value)}
          />
          {inputs.map((input, index) => {
            const row = rows[index];
            const chosen = ingredients.find((i) => i.id === input.ingredientId);
            return (
              <div key={input.key} className={styles.ingredientLine}>
                <Select
                  id={`prep-${input.key}-ingredient`}
                  searchable
                  label={t('adminInventory.entry.ingredient')}
                  value={input.ingredientId}
                  error={tried && !input.ingredientId ? t('adminInventory.entry.pick') : undefined}
                  onChange={(event) =>
                    setInputs((all) =>
                      all.map((l) =>
                        l.key === input.key
                          ? { ...l, ingredientId: event.target.value, unit: '' }
                          : l,
                      ),
                    )
                  }
                >
                  <option value="" disabled>
                    {t('adminInventory.entry.pickPlaceholder')}
                  </option>
                  {raw.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </Select>
                <Input
                  id={`prep-${input.key}-quantity`}
                  label={t('adminInventory.prep.perBatch')}
                  inputMode="decimal"
                  value={input.quantity}
                  error={
                    tried && !(row?.value && row.value > 0)
                      ? t('adminInventory.entry.quantityError')
                      : undefined
                  }
                  onChange={(event) =>
                    setInputs((all) =>
                      all.map((l) =>
                        l.key === input.key ? { ...l, quantity: event.target.value } : l,
                      ),
                    )
                  }
                />
                {chosen && (
                  <Select
                    id={`prep-${input.key}-unit`}
                    label={t('adminInventory.entry.in')}
                    value={input.unit || chosen.unit}
                    onChange={(event) =>
                      setInputs((all) =>
                        all.map((l) =>
                          l.key === input.key
                            ? { ...l, unit: event.target.value as InventoryUnit }
                            : l,
                        ),
                      )
                    }
                  >
                    {unitsLike(chosen.unit).map((u) => (
                      <option key={u} value={u}>
                        {text.unit(u)}
                      </option>
                    ))}
                  </Select>
                )}
                <IconButton
                  icon="trash"
                  label={t('adminInventory.recipes.removeLine')}
                  onClick={() => setInputs((all) => all.filter((l) => l.key !== input.key))}
                />
              </div>
            );
          })}
          <Button
            variant="ghost"
            iconStart="plus"
            onClick={() =>
              setInputs((all) => [
                ...all,
                { key: draftKey(), ingredientId: '', quantity: '', unit: '' },
              ])
            }
          >
            {t('adminInventory.recipes.addLine')}
          </Button>
        </>
      )}
    </section>
  );
}
