'use client';

import { useContent } from '@/api/hooks';
import { Button, Dialog, Icon } from '@/components/ui';
import { dueOn } from '@/lib/adminOrders';
import { ledgerOf, refundable } from '@/lib/adminPayments';
import { hasFeature } from '@/lib/adminPlan';
import { tablePath } from '@/lib/adminNav';
import type { Order } from '@/types/order';
import { OrderSummary } from '../orders/OrderSummary';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { methodIcon, usePaymentText } from './usePaymentText';
import { PaymentFix } from './PaymentFix';
import { ProofThumbs } from './ProofThumbs';
import styles from './PaymentDialogs.module.css';
import { refundedDishes } from '@/lib/refundItems';

/**
 * One order from the Payments page: everything on it (items, bill, status), every payment and
 * refund on it with when, how and who, and what can be done — Collect what's due, Refund what
 * was paid, Print the receipt, or open its table. Without `onCollect` and `onRefund` it only
 * shows (the activity log's "View bill").
 */
export function PaymentOrderDialog({
  order,
  onClose,
  onCollect,
  onRefund,
  onPrint,
  fixing = false,
}: {
  order: Order | undefined;
  onClose: () => void;
  onCollect?: (order: Order) => void;
  onRefund?: (order: Order) => void;
  onPrint: (order: Order) => void;
  /** Payments taken in person can be fixed here (the Payments page; not the audit's view). */
  fixing?: boolean;
}) {
  const t = useContent('common');
  const { branch, clock, can } = useAdminWorkspace();
  const { amount, methodName } = usePaymentText();
  if (!order) return null;
  const ledger = ledgerOf(order);
  const due = dueOn(order);
  const canRefund = refundable(order) > 0;

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminPayments.order.title', { order: order.id })}
      description={t('adminOrder.subtitle', {
        name: order.customerName,
        where:
          order.mode === 'dineIn' && order.table !== undefined
            ? t('adminHome.queue.where.table', { table: order.table })
            : t(`modes.${order.mode}`),
        time: clock.dateTime(order.placedAt),
      })}
      className={styles.dialog}
      footer={
        <div className={styles.orderActions}>
          {onCollect && due > 0 && can('payments.collect') && (
            <Button block iconStart="cash" meta={amount(due)} onClick={() => onCollect(order)}>
              {t('adminPayments.order.collect')}
            </Button>
          )}
          <div className={styles.orderSecondary}>
            <Button variant="secondary" iconStart="receipt" onClick={() => onPrint(order)}>
              {t('adminPayments.order.print')}
            </Button>
            {onRefund && canRefund && can('refunds.give') && hasFeature(branch, 'refunds') && (
              <Button variant="secondary" iconStart="refresh" onClick={() => onRefund(order)}>
                {t('adminPayments.order.refund')}
              </Button>
            )}
            {order.table !== undefined && (
              <Button variant="ghost" iconStart="table" href={tablePath(order.table)}>
                {t('adminPayments.order.table', { table: order.table })}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className={styles.form}>
        <section className={styles.block} aria-labelledby="order-payments">
          <h3 id="order-payments" className={styles.blockTitle}>
            {t('adminPayments.order.history')}
          </h3>
          {ledger.length > 0 ? (
            <ol className={styles.history}>
              {ledger.map((entry) => {
                const refund = entry.kind === 'refund';
                return (
                  <li key={entry.id} className={styles.historyItem} data-kind={entry.kind}>
                    <span className={styles.historyIcon} aria-hidden="true">
                      <Icon name={refund ? 'refresh' : methodIcon(entry.method)} size="xs" />
                    </span>
                    <span className={styles.historyBody}>
                      <span className={styles.historyTitle}>
                        {t(refund ? 'adminPayments.entry.refund' : 'adminPayments.entry.payment')}
                        {' · '}
                        {methodName(entry.method)}
                      </span>
                      <span className={styles.historyMeta}>
                        {[
                          clock.dateTime(entry.at),
                          entry.by && t('adminPayments.entry.by', { name: entry.by }),
                          entry.transactionRef &&
                            t('adminPayments.entry.ref', { ref: entry.transactionRef }),
                          entry.reason && t(`adminPayments.entry.reasons.${entry.reason}`),
                          refund &&
                            t(
                              entry.status === 'started'
                                ? 'adminPayments.entry.refundStarted'
                                : 'adminPayments.entry.refundDone',
                            ),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {entry.items && entry.items.length > 0 && (
                        <span className={styles.historyNote}>
                          {t('adminPayments.entry.refundedDishes', {
                            dishes: refundedDishes(entry.items),
                          })}
                        </span>
                      )}
                      {entry.note && <span className={styles.historyNote}>{entry.note}</span>}
                      {entry.proofs && entry.proofs.length > 0 && (
                        <ProofThumbs proofs={entry.proofs} />
                      )}
                      {fixing && <PaymentFix order={order} entry={entry} />}
                    </span>
                    <span className={styles.historyAmount}>
                      {amount(refund ? -entry.amount : entry.amount)}
                      {entry.tip ? (
                        <small>{t('adminPayments.entry.tip', { amount: amount(entry.tip) })}</small>
                      ) : null}
                      {entry.waived && entry.waiveReason ? (
                        <small>
                          {t('adminPayments.entry.left', {
                            amount: amount(entry.waived),
                            reason: t(`adminPayments.entry.waiveReasons.${entry.waiveReason}`),
                          })}
                        </small>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className={styles.note}>
              {due > 0
                ? t('adminPayments.order.none', { amount: amount(due) })
                : t('adminPayments.order.noneDue')}
            </p>
          )}
        </section>
        <OrderSummary order={order} />
      </div>
    </Dialog>
  );
}
