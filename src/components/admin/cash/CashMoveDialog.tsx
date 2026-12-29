'use client';

import { useState } from 'react';
import type { CashMovement, CashMovementReason } from '@/api/contracts';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent, useDrawerExpenseOptions } from '@/api/hooks';
import { useAddDrawerExpense, useEditCashMove, useMoveCash } from '@/api/mutations';
import { Button, Dialog, Input, Textarea } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { hasFeature } from '@/lib/adminPlan';
import { MOVEMENT_REASONS } from '@/lib/cashRegister';
import { newEntryId } from '@/lib/inventory';
import { AmountInput, parseAmount } from '../payments/PaymentFields';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import payments from '../payments/PaymentDialogs.module.css';
import fields from '../payments/PaymentFields.module.css';
import styles from './CashRegister.module.css';

/** Food for the kitchen, among the categories' ids. */
const FOOD = 'food';

/**
 * Cash put into the drawer or taken out that isn't an order's: how much, why, a note. With
 * `editing`, that entry corrected on the open drawer (it stays in or out; it then shows what it
 * was first).
 *
 * Cash taken out for something bought says what it was, and is an expense too, so nobody types it
 * again (backend ADR-122). Kitchen food is counted by stock where the package has it: then it's
 * only cash taken out, to be added in Purchases. Without the list (no Expenses in the package, no
 * answer) it's recorded as cash taken out, as before.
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
  const bought = useDrawerExpenseOptions(
    branch.id,
    kind === 'out' && !editing && hasFeature(branch, 'expenses'),
  );
  const spend = useAddDrawerExpense();
  const [amountText, setAmount] = useState(editing ? String(editing.amount) : '');
  const [reason, setReason] = useState<CashMovementReason | null>(editing?.reason ?? null);
  // What was bought: an expense category, or FOOD.
  const [item, setItem] = useState<string | null>(null);
  const [paidTo, setPaidTo] = useState('');
  const [note, setNote] = useState(editing?.note ?? '');
  // Save was tried: what's missing says so.
  const [tried, setTried] = useState(false);
  const amount = parseAmount(amountText);
  const amountBad = amount === null || amount <= 0;
  const options = reason === 'supplies' ? bought.data : undefined;
  // Only cash out of the drawer: stock counts the food itself.
  const stockFood = item === FOOD && options?.food === 'stock';
  const itemMissing = options !== undefined && item === null;
  const waiting = reason === 'supplies' && bought.isLoading;
  const ready = !amountBad && reason !== null && !itemMissing && !waiting;
  const formatted = money.format(amount ?? 0);

  const submit = () => {
    setTried(true);
    if (!ready) return;
    const written = note.trim() || (stockFood ? t('adminCash.move.food') : '');
    const body = { amount, reason, ...(written ? { note: written } : {}) };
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
                ? t('adminCash.errors.recorded', {
                    amount: money.format(error.body?.expense?.amount ?? error.body?.amount ?? 0),
                  })
                : failedMessage(t, error, t('adminCash.errors.failed')),
          { tone: 'error' },
        ),
    };
    if (editing) edit.mutate({ branchId: branch.id, id: editing.id, body }, handlers);
    else if (options && item !== null && !stockFood) {
      spend.mutate(
        {
          branchId: branch.id,
          body: {
            entryId,
            amount,
            ...(item === FOOD ? { food: true } : { categoryId: item }),
            ...(paidTo.trim() ? { paidTo: paidTo.trim() } : {}),
            ...(note.trim() ? { note: note.trim() } : {}),
          },
        },
        handlers,
      );
    } else add.mutate({ branchId: branch.id, body: { entryId, kind, ...body } }, handlers);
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
          loading={add.isPending || edit.isPending || spend.isPending || waiting}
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
                {t(
                  r === 'supplies' && bought.data
                    ? 'adminCash.move.bought'
                    : `adminCash.reasons.${r}`,
                )}
              </button>
            ))}
          </div>
          {tried && reason === null && (
            <p className={fields.error} role="alert">
              {t('adminCash.errors.reason')}
            </p>
          )}
        </div>
        {options && (
          <div role="radiogroup" aria-labelledby="cash-move-item" className={styles.reasons}>
            <p id="cash-move-item" className={styles.label}>
              {t('adminCash.move.item')}
            </p>
            <div className={payments.quick}>
              {[{ id: FOOD, name: t('adminCash.move.food') }, ...options.categories].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={item === c.id}
                  className={payments.quickButton}
                  onClick={() => setItem(c.id)}
                >
                  {c.name}
                </button>
              ))}
            </div>
            {tried && itemMissing && (
              <p className={fields.error} role="alert">
                {t('adminCash.errors.item')}
              </p>
            )}
            {stockFood && <p className="t-small c2">{t('adminCash.move.foodHint')}</p>}
          </div>
        )}
        {options && item !== null && !stockFood && (
          <Input
            id="cash-move-paid-to"
            label={t('adminCash.move.paidTo')}
            optional
            maxLength={80}
            value={paidTo}
            onChange={(event) => setPaidTo(event.target.value)}
          />
        )}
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
