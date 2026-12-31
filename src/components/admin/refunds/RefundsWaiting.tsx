import { useContent } from '@/api/hooks';
import { Button, Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import type { RefundsEntry } from '@/lib/refundsReport';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useReasonLabel } from './useReasonLabel';
import styles from './RefundsPage.module.css';

/** Online refunds still on their way, with Guest got it once the guest has the money. */
export function RefundsWaiting({
  pending,
  late,
  onOpenOrder,
  receivingOrderId,
  onReceived,
}: {
  pending: RefundsEntry[];
  late: (e: RefundsEntry) => boolean;
  onOpenOrder: (orderId: string) => void;
  /** The order whose refund is being marked as received now. */
  receivingOrderId: string | undefined;
  onReceived: (e: RefundsEntry) => void;
}) {
  const t = useContent('common');
  const { clock, money, can } = useAdminWorkspace();
  const { methodName } = usePaymentText();
  const reasonLabel = useReasonLabel();
  return (
    <section className={cx(styles.card, styles.waiting)} aria-labelledby="refunds-pending">
      <h2 id="refunds-pending" className={styles.cardTitle}>
        <Icon name="clock" size="sm" />
        {t('adminRefunds.pending.title')}
      </h2>
      <p className={styles.muted}>{t('adminRefunds.pending.body')}</p>
      <ul className={styles.rows}>
        {pending.map((e) => (
          <li key={e.key} className={cx(styles.row, late(e) && styles.lateRow)}>
            <span className={styles.rowMain}>
              <button
                type="button"
                className={styles.orderLink}
                onClick={() => onOpenOrder(e.order.id)}
              >
                {t('adminPayments.collect.orderLine', {
                  order: e.order.id,
                  name: e.order.customerName,
                })}
              </button>
              {late(e) && (
                <span className={styles.lateLine}>
                  <span className={cx(styles.chip, styles.late)}>
                    {t('adminRefunds.pending.late')}
                  </span>
                  <span className={styles.muted}>{t('adminRefunds.pending.lateHint')}</span>
                </span>
              )}
              <span className={styles.muted}>
                {[
                  clock.dateTime(e.at),
                  e.kind === 'refund' && methodName(e.transaction.method),
                  e.reason && reasonLabel('refund', e.reason),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <span className={styles.rowEnd}>
              <strong>{money.format(e.amount)}</strong>
              {can('refunds.give') && (
                <Button
                  size="sm"
                  iconStart="check"
                  loading={receivingOrderId === e.order.id}
                  onClick={() => onReceived(e)}
                >
                  {t('adminRefunds.pending.received')}
                </Button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
