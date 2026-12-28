'use client';

import { useState } from 'react';
import { ApiError, isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useCollectTablePayment, useFreeTable } from '@/api/mutations';
import { Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { dueOn } from '@/lib/adminOrders';
import { newEntryId } from '@/lib/inventory';
import type { AdminTableDetail } from '@/types/admin';
import type { Order } from '@/types/order';
import { useCollectChoice } from '../payments/CollectFields';
import { CollectScreen } from '../payments/CollectScreen';
import screen from '../payments/CollectScreen.module.css';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useReceiptAfterCollect } from '../shell/ReceiptPrints';

/**
 * The whole table's payment taken in person, at any point of the meal, on the collect form staff
 * see everywhere (CollectFields): each order with something to pay and every charge on it, what's
 * due, how they paid and, for cash, the change. Every one of those orders is then paid in full.
 * Each order stays a bill of its own (collected from its card, or in Payments); this is Pay all
 * together, for one guest paying them all. `onPaid` hears of it once taken (a bill request
 * marked done). `thenFree` (Collect and free): the table is freed right after, once it's paid.
 *
 * With no clear answer (the connection dropped), the bill it sent stays on the form even if the
 * table now shows as paid: pressed again, the server answers the payment it took, or takes it.
 */
export function TableCollectDialog({
  detail,
  onClose,
  onPaid,
  thenFree = false,
}: {
  detail: AdminTableDetail;
  onClose: () => void;
  onPaid?: () => void;
  thenFree?: boolean;
}) {
  const t = useContent('common');
  const { branch, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const { waiveLimit } = usePaymentText();
  const collect = useCollectTablePayment();
  const free = useFreeTable();
  // One id while the form is open: pressed again after a lost answer, it's the same payment.
  const [entryId] = useState(newEntryId);
  const [unanswered, setUnanswered] = useState<Order[] | null>(null);
  const owing = unanswered ?? detail.orders.filter((o) => dueOn(o) > 0);
  const choice = useCollectChoice(owing);
  const receipt = useReceiptAfterCollect();
  const busy = collect.isPending || free.isPending;
  const submit = () => {
    if (!choice.ready || busy) return;
    // The promise form: `onPaid` must run even if the page drops this dialog before the answer.
    collect
      .mutateAsync({
        branchId: branch.id,
        table: detail.table,
        // The orders shown are the ones paid.
        body: { ...choice.body, orders: owing.map((o) => o.id), entryId },
      })
      .then(
        async (paid) => {
          onPaid?.();
          let freed = false;
          if (thenFree) {
            try {
              await free.mutateAsync({ branchId: branch.id, table: detail.table });
              freed = true;
            } catch {
              // Paid all the same: only freeing is left to do.
              showToast(t('adminTableCollect.notFreed', { table: detail.table }), {
                tone: 'error',
              });
              onClose();
              return;
            }
          }
          showToast(
            t(freed ? 'adminTableCollect.doneFreed' : 'adminTableCollect.done', {
              table: detail.table,
            }),
            { tone: 'success', ...receipt(paid.orders) },
          );
          onClose();
        },
        (error: unknown) => {
          const refused = error instanceof ApiError && !error.isNetworkError && error.status < 500;
          setUnanswered(refused ? null : owing);
          showToast(
            isApiError(error, 'register_closed')
              ? t('adminCash.errors.closed')
              : isApiError(error, 'entry_changed')
                ? t('adminPayments.collect.recorded', {
                    amount: money.format(error.body?.amount ?? 0),
                  })
                : isApiError(error, 'bill_changed')
                  ? t('adminPayments.collect.billChanged', {
                      amount: money.format(error.body?.due ?? 0),
                    })
                  : isApiError(error, 'waive_limit')
                    ? waiveLimit(error.body)
                    : failedMessage(t, error, t('adminTableCollect.failed')),
            { tone: 'error' },
          );
        },
      );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      className={screen.dialog}
      title={t('adminTableCollect.title', { table: detail.table })}
      description={t.plural('adminTableCollect.orders', owing.length)}
      footer={
        <Button block iconStart="check" loading={busy} disabled={!choice.ready} onClick={submit}>
          {t(thenFree ? 'adminTables.detail.free.collectAndFree' : 'adminTableCollect.confirm', {
            amount: money.format(choice.toCollect),
          })}
        </Button>
      }
    >
      <CollectScreen orders={owing} choice={choice} onCollect={submit} />
    </Dialog>
  );
}
