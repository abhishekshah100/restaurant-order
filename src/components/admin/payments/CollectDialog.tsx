'use client';

import { useState } from 'react';
import { useContent } from '@/api/hooks';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useCollectPayment, useCollectTablePayment } from '@/api/mutations';
import { Button, Dialog, IconButton } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { newEntryId } from '@/lib/inventory';
import type { Order } from '@/types/order';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useReceiptAfterCollect } from '../shell/ReceiptPrints';
import { useCollectChoice } from './CollectFields';
import { CollectScreen } from './CollectScreen';
import { usePaymentText } from './usePaymentText';
import styles from './PaymentDialogs.module.css';
import screen from './CollectScreen.module.css';

/** What's being paid: one order, or everything due at a table. */
export type CollectTarget =
  { kind: 'order'; order: Order } | { kind: 'table'; table: number; orders: Order[] };

/**
 * Collect payment in person, for one order or a whole table, in full: the bill with every charge
 * on it, what's due, how it was paid and, for cash, what was handed over and the change
 * (CollectFields, the form staff see everywhere). The bill prints from here too.
 */
export function CollectDialog({
  target,
  onClose,
  onPrint,
}: {
  target: CollectTarget | null;
  onClose: () => void;
  onPrint: (target: CollectTarget) => void;
}) {
  if (!target) return null;
  const key = target.kind === 'order' ? target.order.id : `table-${target.table}`;
  return <CollectForm key={key} target={target} onClose={onClose} onPrint={onPrint} />;
}

function CollectForm({
  target,
  onClose,
  onPrint,
}: {
  target: CollectTarget;
  onClose: () => void;
  onPrint: (target: CollectTarget) => void;
}) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { amount: format, waiveLimit } = usePaymentText();
  const { showToast } = useToast();
  const collect = useCollectPayment();
  const collectTable = useCollectTablePayment();
  const orders = target.kind === 'order' ? [target.order] : target.orders;
  const choice = useCollectChoice(orders);
  const { body, toCollect } = choice;
  const receipt = useReceiptAfterCollect();
  // One id while the form is open: pressed again after a lost answer, it's the same payment.
  const [entryId] = useState(newEntryId);

  const busy = collect.isPending || collectTable.isPending;
  const failed = (error: unknown) =>
    showToast(
      isApiError(error, 'nothing_to_pay')
        ? t('adminPayments.nothingToPay')
        : isApiError(error, 'register_closed')
          ? t('adminCash.errors.closed')
          : isApiError(error, 'entry_changed')
            ? t('adminPayments.collect.recorded', { amount: format(error.body?.amount ?? 0) })
            : isApiError(error, 'bill_changed')
              ? t('adminPayments.collect.billChanged', { amount: format(error.body?.due ?? 0) })
              : isApiError(error, 'waive_limit')
                ? waiveLimit(error.body)
                : failedMessage(t, error, t('adminPayments.failed')),
      { tone: 'error' },
    );
  // The message offers the receipt for what was just paid.
  const done = (message: string, paid: Order[]) => {
    showToast(message, { tone: 'success', ...receipt(paid) });
    onClose();
  };

  // The promise form: once nothing is due the page refreshes and closes this dialog, perhaps
  // before the answer is handled, and a mutate() callback would then never run.
  const submit = () => {
    if (!choice.ready || busy) return;
    if (target.kind === 'table') {
      // The orders shown are the ones paid.
      const shown = target.orders.map((o) => o.id);
      collectTable
        .mutateAsync({
          branchId: branch.id,
          table: target.table,
          body: { ...body, orders: shown, entryId },
        })
        .then(
          (paid) =>
            done(
              t('adminPayments.collect.doneTable', {
                table: target.table,
                amount: format(toCollect),
              }),
              paid.orders,
            ),
          failed,
        );
      return;
    }
    collect
      .mutateAsync({ branchId: branch.id, orderId: target.order.id, body: { ...body, entryId } })
      .then(
        (order) =>
          done(
            t('adminPayments.collect.doneOrder', { amount: format(toCollect), order: order.id }),
            [order],
          ),
        failed,
      );
  };

  const title =
    target.kind === 'order'
      ? t('adminPayments.collect.titleOrder')
      : t('adminPayments.collect.titleTable', { table: target.table });
  const description =
    target.kind === 'order'
      ? t('adminPayments.collect.subtitleOrder', {
          order: target.order.id,
          name: target.order.customerName,
        })
      : t.plural('adminPayments.collect.subtitleTable', target.orders.length);

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={title}
      description={description}
      className={screen.dialog}
      footer={
        <div className={styles.footer}>
          <IconButton
            icon="receipt"
            variant="soft"
            label={t('adminPayments.due.printBill')}
            onClick={() => onPrint(target)}
          />
          <Button block iconStart="check" loading={busy} disabled={!choice.ready} onClick={submit}>
            {t('adminPayments.collect.confirm', { amount: format(toCollect) })}
          </Button>
        </div>
      }
    >
      <CollectScreen orders={orders} choice={choice} onCollect={submit} />
    </Dialog>
  );
}
