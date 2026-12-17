'use client';

import { useState } from 'react';
import { useContent } from '@/api/hooks';
import { DateInput } from '@/components/admin/DateInput';
import { Button, Chip, Dialog, Input } from '@/components/ui';
import { OFFER_MODES } from '@/lib/adminOffers';
import {
  PROMO_CODE_MAX,
  PROMO_DESCRIPTION_MAX,
  promoDraft,
  promoErrors,
  typedCode,
  type PromoDraft,
  type PromoField,
} from '@/lib/adminPromoCodes';
import type { StaffPromoCode } from '@/types/promotion';
import { RadioTiles } from '../../payments/PaymentFields';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';
import styles from './OffersManager.module.css';

const TYPES: readonly StaffPromoCode['type'][] = ['percent', 'flat'];

/**
 * Adding or changing a promo code: the code itself (a new one only), what it takes off, the
 * smallest order, its days, how often it can be used, the ways of ordering, the line guests read,
 * and whether it's shown in the cart and switched on.
 */
export function PromoCodeDialog({
  promo,
  taken,
  saving,
  onClose,
  onSave,
}: {
  /** The code to change; a new one when absent. */
  promo?: StaffPromoCode;
  /** The code the server said the branch has already. */
  taken: string | null;
  saving: boolean;
  onClose: () => void;
  onSave: (draft: PromoDraft) => void;
}) {
  const t = useContent('common');
  const { region } = useAdminWorkspace();
  const { symbol } = region.currency;
  const [draft, setDraft] = useState<PromoDraft>(() =>
    promoDraft(
      promo,
      OFFER_MODES.filter((m) => region.modes[m].enabled),
    ),
  );
  const [tried, setTried] = useState(false);
  const set = (patch: Partial<PromoDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const errors = promoErrors(draft);
  const errorFor = (field: PromoField) => {
    if (field === 'code' && taken !== null && draft.code === taken) {
      return t('adminSettings.promoCodes.errors.taken');
    }
    const problem = errors[field];
    return tried && problem ? t(`adminSettings.promoCodes.errors.${problem}`) : undefined;
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={
        promo
          ? t('adminSettings.promoCodes.dialog.editTitle', { code: promo.code })
          : t('adminSettings.promoCodes.dialog.addTitle')
      }
      description={t(
        promo
          ? 'adminSettings.promoCodes.dialog.editDescription'
          : 'adminSettings.promoCodes.dialog.addDescription',
      )}
      className={styles.dialog}
      footer={
        <Button
          block
          iconStart="check"
          loading={saving}
          onClick={() => {
            setTried(true);
            if (Object.keys(errors).length === 0) onSave(draft);
          }}
        >
          {promo
            ? t('adminSettings.promoCodes.dialog.save')
            : t('adminSettings.promoCodes.dialog.addSubmit')}
        </Button>
      }
    >
      <div className={styles.form}>
        {!promo && (
          <Input
            id="promo-code"
            label={t('adminSettings.promoCodes.dialog.code')}
            placeholder={t('adminSettings.promoCodes.dialog.codePlaceholder')}
            hint={t('adminSettings.promoCodes.dialog.codeHint')}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={PROMO_CODE_MAX}
            value={draft.code}
            error={errorFor('code')}
            onChange={(event) => set({ code: typedCode(event.target.value) })}
          />
        )}

        <RadioTiles<StaffPromoCode['type']>
          name="promo-type"
          legend={t('adminSettings.promoCodes.dialog.discount')}
          value={draft.type}
          onChange={(type) => set({ type })}
          columns={2}
          choices={TYPES.map((type) => ({
            id: type,
            label: t(`adminSettings.promoCodes.dialog.types.${type}`),
          }))}
        />

        <div className={styles.row}>
          <Input
            id="promo-value"
            inputMode="decimal"
            label={t(`adminSettings.promoCodes.dialog.value.${draft.type}`, { symbol })}
            value={draft.value}
            error={errorFor('value')}
            onChange={(event) => set({ value: event.target.value })}
          />
          {draft.type === 'percent' && (
            <Input
              id="promo-max"
              inputMode="decimal"
              optional
              label={t('adminSettings.promoCodes.dialog.maxDiscount', { symbol })}
              value={draft.maxDiscount}
              error={errorFor('maxDiscount')}
              onChange={(event) => set({ maxDiscount: event.target.value })}
            />
          )}
          <Input
            id="promo-min"
            inputMode="decimal"
            optional={draft.type === 'percent'}
            label={t('adminSettings.promoCodes.dialog.minOrder', { symbol })}
            hint={t('adminSettings.promoCodes.dialog.minOrderHint')}
            value={draft.minOrder}
            error={errorFor('minOrder')}
            onChange={(event) => set({ minOrder: event.target.value })}
          />
        </div>

        <div className={styles.row}>
          <DateInput
            id="promo-starts"
            optional
            label={t('adminSettings.promoCodes.dialog.startsOn')}
            value={draft.startsOn}
            onChange={(event) => set({ startsOn: event.target.value })}
          />
          <DateInput
            id="promo-ends"
            optional
            label={t('adminSettings.promoCodes.dialog.endsOn')}
            hint={t('adminSettings.promoCodes.dialog.endsOnHint')}
            value={draft.endsOn}
            min={draft.startsOn || undefined}
            error={errorFor('endsOn')}
            onChange={(event) => set({ endsOn: event.target.value })}
          />
          <Input
            id="promo-per-guest"
            inputMode="numeric"
            optional
            label={t('adminSettings.promoCodes.dialog.perGuest')}
            hint={t('adminSettings.promoCodes.dialog.perGuestHint')}
            value={draft.perGuestLimit}
            error={errorFor('perGuestLimit')}
            onChange={(event) => set({ perGuestLimit: event.target.value })}
          />
          <Input
            id="promo-total"
            inputMode="numeric"
            optional
            label={t('adminSettings.promoCodes.dialog.total')}
            hint={t('adminSettings.promoCodes.dialog.totalHint')}
            value={draft.totalLimit}
            error={errorFor('totalLimit')}
            onChange={(event) => set({ totalLimit: event.target.value })}
          />
        </div>

        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>{t('adminSettings.promoCodes.dialog.modes')}</legend>
          <div className={styles.chips}>
            {OFFER_MODES.map((mode) => (
              <Chip
                key={mode}
                pressed={draft.modes.includes(mode)}
                onClick={() =>
                  set({
                    modes: draft.modes.includes(mode)
                      ? draft.modes.filter((m) => m !== mode)
                      : [...draft.modes, mode],
                  })
                }
              >
                {t(`modes.${mode}`)}
              </Chip>
            ))}
          </div>
          {errorFor('modes') && <p className={styles.error}>{errorFor('modes')}</p>}
        </fieldset>

        <Input
          id="promo-description"
          optional
          label={t('adminSettings.promoCodes.dialog.description')}
          placeholder={t('adminSettings.promoCodes.dialog.descriptionPlaceholder')}
          hint={t('adminSettings.promoCodes.dialog.descriptionHint')}
          maxLength={PROMO_DESCRIPTION_MAX}
          value={draft.description}
          onChange={(event) => set({ description: event.target.value })}
        />

        {(['listed', 'active'] as const).map((field) => (
          <label key={field} className={styles.switchRow}>
            <input
              type="checkbox"
              className={styles.switch}
              checked={draft[field]}
              onChange={(event) => set({ [field]: event.target.checked })}
            />
            <span>
              <span className={styles.switchLabel}>
                {t(`adminSettings.promoCodes.dialog.${field}`)}
              </span>
              <span className={styles.hint}>
                {t(`adminSettings.promoCodes.dialog.${field}Hint`)}
              </span>
            </span>
          </label>
        ))}
      </div>
    </Dialog>
  );
}
