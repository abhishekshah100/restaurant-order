'use client';

import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useRecordDeposit } from '@/api/mutations';
import { Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { depositAsked } from '@/lib/reservations';
import type { Reservation, ReservationRules } from '@/types/admin';
import type { AtTableMethodKey } from '@/types/branch';
import { AmountInput, parseAmount } from '../payments/PaymentFields';
import { ProofPicker } from '../payments/ProofPicker';
import { ShowQrButton } from '../payments/PaymentQrView';
import { useProofPhotos } from '../payments/useProofPhotos';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useGuestNoShows } from './useGuestNoShows';
import payments from '../payments/PaymentDialogs.module.css';
import styles from './ReservationExtras.module.css';

/** The photos' row in useProofPhotos (one deposit at a time). */
const PROOF_ROW = 'deposit';

/**
 * The guest's advance for a booking: how much (what the booking rules ask to start with, for the
 * party's size or the guest's past no-shows), how they paid, and for anything but cash proof
 * photos. Cash goes into the open cash register.
 */
export function DepositDialog({
  reservation: r,
  rules,
  onClose,
}: {
  reservation: Reservation;
  rules?: ReservationRules;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, region, money } = useAdminWorkspace();
  const { methodName } = usePaymentText();
  const { showToast } = useToast();
  const record = useRecordDeposit();
  const proofs = useProofPhotos(branch.id);
  const asked = depositAsked(rules, r.partySize, useGuestNoShows(r.phone));
  // The amount asked until staff type another (their past no-shows are read as this opens).
  const [typed, setAmount] = useState<string | null>(null);
  const amountText = typed ?? (asked > 0 ? String(asked) : '');
  const methods = region.payments.atTable;
  const [method, setMethod] = useState<AtTableMethodKey>(
    methods.includes('cash') ? 'cash' : methods[0]!,
  );
  const amount = parseAmount(amountText);
  const photos = method === 'cash' ? [] : proofs.keysOf(PROOF_ROW);
  const amountWrong = amount === null || amount <= 0;
  const ready = !amountWrong && !proofs.unsettled([PROOF_ROW]);
  // Confirm was tapped: a missing amount says so under its box.
  const [tried, setTried] = useState(false);

  const submit = () => {
    setTried(true);
    if (!ready || amount === null) return;
    record.mutate(
      {
        branchId: branch.id,
        id: r.id,
        body: { amount, method, ...(photos.length > 0 ? { proofs: photos } : {}) },
      },
      {
        onSuccess: () => {
          showToast(t('adminReservations.deposit.done', { amount: money.format(amount) }), {
            tone: 'success',
          });
          onClose();
        },
        onError: (error) =>
          showToast(
            isApiError(error, 'register_closed')
              ? t('adminReservations.deposit.registerClosed')
              : isApiError(error, 'deposit_exists')
                ? t('adminReservations.deposit.exists')
                : failedMessage(t, error, t('adminReservations.deposit.failed')),
            { tone: 'error' },
          ),
      },
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminReservations.deposit.dialogTitle', { id: r.id })}
      footer={
        <Button
          block
          iconStart="check"
          disabled={proofs.unsettled([PROOF_ROW])}
          loading={record.isPending}
          onClick={submit}
        >
          {t('adminReservations.deposit.confirm', { amount: money.format(amount ?? 0) })}
        </Button>
      }
    >
      <div className={styles.form}>
        <AmountInput
          id="deposit-amount"
          label={t('adminReservations.deposit.amount')}
          symbol={region.currency.symbol}
          value={amountText}
          error={tried && amountWrong ? t('adminReservations.deposit.amountError') : undefined}
          onChange={setAmount}
          hint={
            asked > 0 && rules
              ? t('adminReservations.deposit.asked', {
                  amount: money.format(asked),
                  people: r.partySize,
                  each: money.format(rules.depositPerPerson),
                })
              : undefined
          }
        />
        <div role="radiogroup" aria-labelledby="deposit-method" className={styles.block}>
          <p id="deposit-method" className={styles.label}>
            {t('adminReservations.deposit.method')}
          </p>
          <div className={payments.quick}>
            {methods.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={method === m}
                className={payments.quickButton}
                onClick={() => {
                  if (m === 'cash') proofs.drop(PROOF_ROW);
                  setMethod(m);
                }}
              >
                {methodName(m)}
              </button>
            ))}
          </div>
        </div>
        <ShowQrButton method={method} amount={amount ?? 0} />
        {method !== 'cash' && (
          <ProofPicker
            id="deposit-proofs"
            photos={proofs.photosOf(PROOF_ROW)}
            onAdd={(files) => proofs.add(PROOF_ROW, files)}
            onRemove={(photo) => proofs.remove(PROOF_ROW, photo)}
          />
        )}
      </div>
    </Dialog>
  );
}
