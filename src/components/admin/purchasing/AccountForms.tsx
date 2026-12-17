'use client';

import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import {
  useCancelSupplierPayment,
  useSetReturnCredit,
  useSetSupplierOpening,
} from '@/api/mutations';
import { Button, Dialog, Input, Textarea } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { parseCost, quantityText } from '@/lib/inventory';
import type { SupplierAccount, SupplierPayment, SupplierReturnCredit } from '@/types/purchasing';
import { useExpenseText } from '../expenses/useExpenseText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import forms from '../expenses/Expenses.module.css';

/*
 * The small forms of a supplier's account: what was owed from before, a return's credit, and
 * cancelling a payment. Each closes back to the account.
 */

const root = 'adminPurchasing.payments';

/** Said once saved (and closed), or why it didn't save. */
function useOutcome(onClose: () => void) {
  const t = useContent('common');
  const { showToast } = useToast();
  return (done: string) => ({
    onSuccess: () => {
      showToast(done, { tone: 'success' });
      onClose();
    },
    onError: (error: unknown) =>
      showToast(
        isApiError(error, 'payment_cancelled')
          ? t(`${root}.errors.cancelled`)
          : failedMessage(t, error, t(`${root}.errors.failed`)),
        { tone: 'error' },
      ),
  });
}

/** What was still owed when the branch started keeping track; 0 for nothing. */
export function OpeningDialog({
  account,
  onClose,
}: {
  account: SupplierAccount;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, clock, region } = useAdminWorkspace();
  const save = useSetSupplierOpening();
  const outcome = useOutcome(onClose);
  const [typed, setTyped] = useState(quantityText(account.opening.amount));
  const [tried, setTried] = useState(false);
  const amount = parseCost(typed);
  const date = clock.day(account.startedOn);
  const submit = () => {
    setTried(true);
    if (amount === null) return;
    save.mutate(
      { branchId: branch.id, id: account.supplier.id, amount },
      outcome(t(`${root}.account.openingSaved`)),
    );
  };
  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={account.supplier.name}
      footer={
        <Button block iconStart="check" loading={save.isPending} onClick={submit}>
          {t(`${root}.account.openingSave`)}
        </Button>
      }
    >
      <Input
        id="supplier-opening"
        label={`${t(`${root}.account.openingLabel`, { date })} (${region.currency.symbol})`}
        inputMode="decimal"
        autoComplete="off"
        maxLength={10}
        hint={t(`${root}.account.openingHint`)}
        value={typed}
        error={tried && amount === null ? t(`${root}.account.openingError`) : undefined}
        onChange={(event) => setTyped(event.target.value.replace(/[^\d.]/g, ''))}
      />
    </Dialog>
  );
}

/** What the supplier took off for goods sent back; emptied, the items' prices again. */
export function ReturnCreditDialog({
  entry,
  onClose,
}: {
  entry: SupplierReturnCredit;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, region } = useAdminWorkspace();
  const save = useSetReturnCredit();
  const outcome = useOutcome(onClose);
  const [typed, setTyped] = useState(entry.typed ? String(entry.credit) : '');
  const [tried, setTried] = useState(false);
  const credit = typed.trim() ? parseCost(typed) : null;
  const wrong = typed.trim() !== '' && credit === null;
  const submit = () => {
    setTried(true);
    if (wrong) return;
    save.mutate(
      { branchId: branch.id, id: entry.id, credit },
      outcome(t(`${root}.creditForm.saved`)),
    );
  };
  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t(`${root}.creditForm.title`)}
      footer={
        <Button block iconStart="check" loading={save.isPending} onClick={submit}>
          {t(`${root}.creditForm.save`)}
        </Button>
      }
    >
      <Input
        id="return-credit"
        label={`${t(`${root}.creditForm.label`)} (${region.currency.symbol})`}
        optional
        inputMode="decimal"
        autoComplete="off"
        maxLength={10}
        hint={t(`${root}.creditForm.hint`)}
        value={typed}
        error={tried && wrong ? t(`${root}.creditForm.error`) : undefined}
        onChange={(event) => setTyped(event.target.value.replace(/[^\d.]/g, ''))}
      />
    </Dialog>
  );
}

/** A payment cancelled with why: kept in the list, and its bills are to pay again. */
export function CancelPaymentDialog({
  payment: p,
  onClose,
}: {
  payment: SupplierPayment;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, clock } = useAdminWorkspace();
  const text = useExpenseText();
  const cancel = useCancelSupplierPayment();
  const outcome = useOutcome(onClose);
  const [why, setWhy] = useState('');
  const [tried, setTried] = useState(false);
  const amount = text.amount(p.amount);
  const submit = () => {
    setTried(true);
    if (why.trim() === '') return;
    cancel.mutate(
      { branchId: branch.id, id: p.id, reason: why.trim() },
      outcome(t(`${root}.cancel.done`, { amount })),
    );
  };
  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t(`${root}.cancel.title`)}
      description={t(`${root}.cancel.body`)}
      footer={
        <div className={forms.actions}>
          <Button variant="secondary" onClick={onClose}>
            {t(`${root}.cancel.back`)}
          </Button>
          <Button loading={cancel.isPending} onClick={submit}>
            {t(`${root}.cancel.confirm`)}
          </Button>
        </div>
      }
    >
      <div className={forms.form}>
        <p>
          <strong>{amount}</strong> · {p.supplier.name} · {clock.day(p.day)}
        </p>
        {p.method === 'drawer' && (
          <p className={forms.hint}>
            {t(`${root}.cancel.${p.drawerClosed ? 'drawerClosed' : 'drawerOpen'}`)}
          </p>
        )}
        <Textarea
          id="payment-cancel-why"
          label={t(`${root}.cancel.why`)}
          rows={2}
          maxLength={200}
          placeholder={t(`${root}.cancel.whyPlaceholder`)}
          value={why}
          error={tried && why.trim() === '' ? t(`${root}.errors.why`) : undefined}
          onChange={(event) => setWhy(event.target.value)}
        />
      </div>
    </Dialog>
  );
}
