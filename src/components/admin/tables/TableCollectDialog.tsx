'use client';

import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useCollectTablePayment } from '@/api/mutations';
import { Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { dueOn } from '@/lib/adminOrders';
import type { AdminTableDetail } from '@/types/admin';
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
 * together, for one guest paying them all.
 */
export function TableCollectDialog({
  detail,
  onClose,
}: {
  detail: AdminTableDetail;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const { waiveLimit } = usePaymentText();
  const collect = useCollectTablePayment();
  const owing = detail.orders.filter((o) => dueOn(o) > 0);
  const choice = useCollectChoice(owing);
  const receipt = useReceiptAfterCollect();

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      className={screen.dialog}
      title={t('adminTableCollect.title', { table: detail.table })}
      description={t.plural('adminTableCollect.orders', owing.length)}
      footer={
        <Button
          block
          iconStart="check"
          loading={collect.isPending}
          disabled={!choice.ready}
          onClick={() =>
            collect.mutate(
              {
                branchId: branch.id,
                table: detail.table,
                // The orders shown are the ones paid.
                body: { ...choice.body, orders: owing.map((o) => o.id) },
              },
              {
                onSuccess: (paid) => {
                  showToast(t('adminTableCollect.done', { table: detail.table }), {
                    tone: 'success',
                    ...receipt(paid.orders),
                  });
                  onClose();
                },
                onError: (error) =>
                  showToast(
                    isApiError(error, 'register_closed')
                      ? t('adminCash.errors.closed')
                      : isApiError(error, 'bill_changed')
                        ? t('adminPayments.collect.billChanged', {
                            amount: money.format(error.body?.due ?? 0),
                          })
                        : isApiError(error, 'waive_limit')
                          ? waiveLimit(error.body)
                          : failedMessage(t, error, t('adminTableCollect.failed')),
                    { tone: 'error' },
                  ),
              },
            )
          }
        >
          {t('adminTableCollect.confirm', { amount: money.format(choice.toCollect) })}
        </Button>
      }
    >
      <CollectScreen orders={owing} choice={choice} />
    </Dialog>
  );
}
