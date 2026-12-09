'use client';

import { useContent } from '@/api/hooks';
import type { ReservationRules } from '@/types/admin';
import type { AtTableMethodKey } from '@/types/branch';
import { AmountInput, parseAmount } from '../payments/PaymentFields';
import { ProofPicker } from '../payments/ProofPicker';
import { ShowQrButton } from '../payments/PaymentQrView';
import type { useProofPhotos } from '../payments/useProofPhotos';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import payments from '../payments/PaymentDialogs.module.css';
import styles from './ReservationEditor.module.css';

/** The advance typed into the booking form: empty for none. */
export interface AdvanceInput {
  amountText: string;
  method: AtTableMethodKey;
}

/** The proof photos' row in useProofPhotos (one advance per form). */
export const ADVANCE_PROOFS = 'advance';

/** The advance to record: its amount, 0 for none, null when what was typed isn't one. */
export function advanceAmount({ amountText }: AdvanceInput): number | null {
  if (amountText.trim() === '') return 0;
  const amount = parseAmount(amountText);
  return amount !== null && amount > 0 ? amount : null;
}

/**
 * The booking form's optional advance (deposit): how much, how the guest paid, the branch's
 * payment QR to show them, and proof photos for anything but cash. The booking rules' asked
 * amount is offered in a tap, never filled in, so an empty box means no advance. Recorded
 * once the booking is saved (POST …/reservations/:id/deposit); cash goes into the open drawer.
 */
export function AdvanceFields({
  value,
  onChange,
  asked,
  partySize,
  rules,
  error,
  proofs,
  held,
}: {
  value: AdvanceInput;
  onChange: (value: AdvanceInput) => void;
  /** What the booking rules ask for this party; 0: nothing. */
  asked: number;
  partySize: number;
  rules?: ReservationRules;
  error: boolean;
  proofs: ReturnType<typeof useProofPhotos>;
  /** Editing a booking whose advance is held: its amount can change, not how it was paid. */
  held?: { method: string };
}) {
  const t = useContent('common');
  const { region, money } = useAdminWorkspace();
  const { methodName } = usePaymentText();
  const amount = advanceAmount(value) ?? 0;
  const methods = region.payments.atTable;

  return (
    <section className={`${styles.section} ${styles.advance}`} aria-labelledby="res-advance">
      <div className={styles.headingRow}>
        <h3 id="res-advance" className={styles.heading}>
          {t('adminReservations.editor.advance.title')}
          {!held && (
            <span className={styles.optional}>
              {t('adminReservations.editor.advance.optional')}
            </span>
          )}
        </h3>
        <p className={styles.hint}>
          {t(
            held
              ? 'adminReservations.editor.advance.heldHint'
              : 'adminReservations.editor.advance.hint',
          )}
        </p>
      </div>
      <div className={styles.fields}>
        <AmountInput
          id="res-advance-amount"
          label={t('adminReservations.editor.advance.amount')}
          symbol={region.currency.symbol}
          value={value.amountText}
          error={
            error
              ? t(
                  held
                    ? 'adminReservations.editor.advance.heldError'
                    : 'adminReservations.editor.advance.error',
                )
              : undefined
          }
          onChange={(amountText) => onChange({ ...value, amountText })}
          hint={
            asked > 0 && rules
              ? t('adminReservations.editor.advance.asked', {
                  amount: money.format(asked),
                  people: partySize,
                  each: money.format(rules.depositPerPerson),
                })
              : undefined
          }
        />
        {held ? (
          <p className={styles.lengthField}>
            <span className={styles.label}>{t('adminReservations.editor.advance.method')}</span>
            <span>{methodName(held.method)}</span>
          </p>
        ) : (
          <div
            role="radiogroup"
            aria-labelledby="res-advance-method"
            className={styles.lengthField}
          >
            <span id="res-advance-method" className={styles.label}>
              {t('adminReservations.editor.advance.method')}
            </span>
            <div className={payments.quick}>
              {methods.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={value.method === m}
                  className={payments.quickButton}
                  onClick={() => {
                    if (m === 'cash') proofs.drop(ADVANCE_PROOFS);
                    onChange({ ...value, method: m });
                  }}
                >
                  {methodName(m)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {!held && asked > 0 && value.amountText.trim() === '' && (
        <button
          type="button"
          className={styles.useAsked}
          onClick={() => onChange({ ...value, amountText: String(asked) })}
        >
          {t('adminReservations.editor.advance.useAsked', { amount: money.format(asked) })}
        </button>
      )}
      {!held && amount > 0 && <ShowQrButton method={value.method} amount={amount} />}
      {!held && amount > 0 && value.method !== 'cash' && (
        <ProofPicker
          id="res-advance-proofs"
          photos={proofs.photosOf(ADVANCE_PROOFS)}
          onAdd={(files) => proofs.add(ADVANCE_PROOFS, files)}
          onRemove={(photo) => proofs.remove(ADVANCE_PROOFS, photo)}
        />
      )}
    </section>
  );
}
