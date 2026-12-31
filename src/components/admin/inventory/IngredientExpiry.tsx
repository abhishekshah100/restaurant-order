import { useContent } from '@/api/hooks';
import { Input } from '@/components/ui';
import type { Ingredient } from '@/types/inventory';
import styles from './Inventory.module.css';

/** Use-by dates: whether it's kept with them, how long it lasts, and when to warn. */
export function IngredientExpiry({
  ingredient,
  on: expiryOn,
  onToggle: setExpiryOn,
  shelfLife,
  shelfLifeWrong,
  onShelfLife: setShelfLife,
  warnDays,
  warnDaysWrong,
  onWarnDays: setWarnDays,
}: {
  ingredient: Ingredient | undefined;
  on: boolean;
  onToggle: (on: boolean) => void;
  shelfLife: string;
  shelfLifeWrong: boolean;
  onShelfLife: (days: string) => void;
  warnDays: string;
  warnDaysWrong: boolean;
  onWarnDays: (days: string) => void;
}) {
  const t = useContent('common');
  return (
    <section className={styles.block} aria-labelledby="ingredient-expiry">
      <h3 id="ingredient-expiry" className={styles.blockTitle}>
        {t('adminInventory.expiry.title')}
      </h3>
      <label className={styles.actions}>
        <input
          type="checkbox"
          checked={expiryOn}
          onChange={(event) => setExpiryOn(event.target.checked)}
        />
        <span>{t('adminInventory.expiry.toggle')}</span>
      </label>
      <p className={styles.muted}>
        {expiryOn && !ingredient?.expiry && ingredient
          ? t('adminInventory.expiry.startHint')
          : t('adminInventory.expiry.hint')}
      </p>
      {expiryOn && (
        <div className={styles.fieldRow}>
          <Input
            id="expiry-shelf-life"
            label={t('adminInventory.expiry.shelfLife')}
            hint={t('adminInventory.expiry.shelfLifeHint')}
            inputMode="numeric"
            autoComplete="off"
            value={shelfLife}
            error={shelfLifeWrong ? t('adminInventory.expiry.shelfLifeError') : undefined}
            onChange={(event) => setShelfLife(event.target.value)}
          />
          <Input
            id="expiry-warn"
            label={t('adminInventory.expiry.warnDays')}
            inputMode="numeric"
            autoComplete="off"
            value={warnDays}
            error={warnDaysWrong ? t('adminInventory.expiry.warnError') : undefined}
            onChange={(event) => setWarnDays(event.target.value)}
          />
        </div>
      )}
    </section>
  );
}
