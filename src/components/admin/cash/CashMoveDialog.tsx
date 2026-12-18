'use client';

import { useState } from 'react';
import type { CashMovement, CashMovementReason } from '@/api/contracts';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useEditCashMove, useMoveCash } from '@/api/mutations';
import { Button, Dialog, Textarea } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { MOVEMENT_REASONS } from '@/lib/cashRegister';
import { newEntryId } from '@/lib/inventory';
import { AmountInput, parseAmount } from '../payments/PaymentFields';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import payments from '../payments/PaymentDialogs.module.css';
import fields from '../payments/PaymentFields.module.css';
import styles from './CashRegister.module.css';

/**
 * Cash put into the drawer or taken out that isn't an order's: how much, why, a note. With
 * `editing`, that entry corrected on the open drawer (it stays in or out; it then shows what it
 * was first).
 */
export function CashMoveDialog({
  kind,
  editing,
  onClose,
}: {
  kind: 'in' | 'out';
  editing?: CashMovement;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, region, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const add = useMoveCash();
  const edit = useEditCashMove();
  // One entry per form: sent again after a lost answer, the server records it once.
  const [entryId] = useState(newEntryId);
  const move = editing ? edit : add;
  const [amountText, setAmount] = useState(editing ? String(editing.amount) : '');
  const [reason, setReason] = useState<CashMovementReason | null>(editing?.reason ?? null);
  const [note, setNote] = useState(editing?.note ?? '');
  // Save was tried: what's missing says so.
  const [tried, setTried] = useState(false);
  const amount = parseAmount(amountText);
  const amountBad = amount === null || amount <= 0;
  const ready = !amountBad && reason !== null;
  const formatted = money.format(amount ?? 0);

  const submit = () => {
    setTried(true);
    if (!ready) return;
    const body = { amount, reason, ...(note.trim() ? { note: note.trim() } : {}) };
    const handlers = {
      onSuccess: () => {
        showToast(
          editing
            ? t('adminCash.edit.done', { amount: formatted })
            : t(kind === 'in' ? 'adminCash.move.doneIn' : 'adminCash.move.doneOut', {
                amount: formatted,
              }),
          { tone: 'success' },
        );
        onClose();
      },
      onError: (error: unknown) =>
        showToast(
          isApiError(error, 'register_closed')
            ? t(editing ? 'adminCash.reverse.closed' : 'adminCash.errors.closed')
            : isApiError(error, 'already_reversed')
              ? t('adminCash.reverse.already')
              : isApiError(error, 'entry_changed')
                ? t('adminCash.errors.recorded', { amount: money.format(error.body?.amount ?? 0) })
                : failedMessage(t, error, t('adminCash.errors.failed')),
          { tone: 'error' },
        ),
    };
    if (editing) edit.mutate({ branchId: branch.id, id: editing.id, body }, handlers);
    else add.mutate({ branchId: branch.id, body: { entryId, kind, ...body } }, handlers);
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={
        editing
          ? t(kind === 'in' ? 'adminCash.edit.titleIn' : 'adminCash.edit.titleOut')
          : t(kind === 'in' ? 'adminCash.move.titleIn' : 'adminCash.move.titleOut')
      }
      footer={
        <Button
          block
          iconStart={editing ? 'check' : kind === 'in' ? 'plus' : 'minus'}
          loading={move.isPending}
          onClick={submit}
        >
          {editing
            ? t('adminCash.edit.confirm', { amount: formatted })
            : t(kind === 'in' ? 'adminCash.move.confirmIn' : 'adminCash.move.confirmOut', {
                amount: formatted,
              })}
        </Button>
      }
    >
      <div className={styles.form}>
        <AmountInput
          id="cash-move-amount"
          label={t('adminCash.move.amount')}
          symbol={region.currency.symbol}
          value={amountText}
          error={tried && amountBad ? t('adminCash.errors.amount') : undefined}
          onChange={setAmount}
        />
        <div role="radiogroup" aria-labelledby="cash-move-why" className={styles.reasons}>
          <p id="cash-move-why" className={styles.label}>
            {t('adminCash.move.reason')}
          </p>
          <div className={payments.quick}>
            {MOVEMENT_REASONS[kind].map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={reason === r}
                className={payments.quickButton}
                onClick={() => setReason(r)}
              >
                {t(`adminCash.reasons.${r}`)}
              </button>
            ))}
          </div>
          {tried && reason === null && (
            <p className={fields.error} role="alert">
              {t('adminCash.errors.reason')}
            </p>
          )}
        </div>
        <Textarea
          id="cash-move-note"
          label={t('adminCash.move.note')}
          optional
          rows={2}
          maxLength={200}
          placeholder={t('adminCash.move.notePlaceholder')}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
    </Dialog>
  );
}
