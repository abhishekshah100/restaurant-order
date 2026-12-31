import type { HistoryOrder } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { Icon, StatusPill } from '@/components/ui';
import { cx } from '@/lib/cx';
import { groupByDay } from '@/lib/dayRange';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { PaymentBadge } from './PaymentBadge';
import { useHistoryText } from './useHistoryText';
import styles from './OrderHistory.module.css';

/** The orders under the day they were placed, newest first; a tap opens one. */
export function OrderHistoryDays({
  orders,
  opening,
  onOpen,
}: {
  orders: readonly HistoryOrder[];
  /** One is being read: no other opens meanwhile. */
  opening: boolean;
  onOpen: (orderId: string) => void;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const text = usePaymentText();
  const { cancelText, paymentText } = useHistoryText();
  const dayLabel = (key: string) => clock.day(key);
  return groupByDay(orders, (o) => clock.dayKey(o.placedAt)).map(({ day, items: ofDay }) => (
    <section key={day} aria-labelledby={`order-history-${day}`}>
      <h3 id={`order-history-${day}`} className={styles.day}>
        {t.plural('adminOrders.history.day', ofDay.length, { date: dayLabel(day) })}
      </h3>
      <ul className={styles.list}>
        {ofDay.map((order) => (
          <li key={order.id}>
            <button
              type="button"
              className={styles.row}
              aria-label={t('adminOrders.history.row.open', { order: order.id })}
              disabled={opening}
              onClick={() => onOpen(order.id)}
            >
              <span className={styles.time}>{clock.time(order.placedAt)}</span>
              <span className={styles.main}>
                <span className={styles.name}>
                  {t('adminOrders.history.row.title', {
                    order: order.id,
                    name: order.customerName,
                  })}
                </span>
                <span className={styles.meta}>
                  {[
                    text.where(order),
                    t.plural('adminOrders.history.row.items', order.items),
                    order.takenBy
                      ? t('adminOrders.history.row.takenBy', { name: order.takenBy })
                      : t('adminOrders.history.row.byGuest'),
                  ].join(' · ')}
                </span>
                {order.status === 'cancelled' && (
                  <span className={styles.cancelled}>{cancelText(order)}</span>
                )}
              </span>
              <span className={styles.side}>
                <span className={cx(styles.total, order.status === 'cancelled' && styles.struck)}>
                  {text.amount(order.total)}
                </span>
                {order.status === 'cancelled' ? (
                  <StatusPill status={order.status} />
                ) : order.due > 0 ? (
                  <span className={styles.due}>
                    {t('adminOrders.history.row.due', {
                      amount: text.amount(order.due),
                    })}
                  </span>
                ) : (
                  <PaymentBadge status={order.paymentStatus}>{paymentText(order)}</PaymentBadge>
                )}
              </span>
              <Icon name="chev" size="sm" className={styles.chevron} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  ));
}
