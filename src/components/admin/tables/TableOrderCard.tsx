import { useState } from 'react';
import { useContent } from '@/api/hooks';
import { useMarkServed } from '@/api/mutations';
import { Icon, StatusPill } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { dueOn, readyRounds } from '@/lib/adminOrders';
import { cx } from '@/lib/cx';
import type { Order } from '@/types/order';
import { PaymentBadge } from '../orders/PaymentBadge';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './TableOrderCard.module.css';

/** Dishes named on the card before "+2 more". */
const PREVIEW_ITEMS = 2;

/**
 * One open order at the table: its number and kitchen status, who ordered and when, the first
 * dishes, and its total with the payment state. The card opens the order's details. Its actions:
 * Add round (a new round on the same bill, while something is due) or New order (paid in full: a
 * new bill for the same guest), Change (the round the kitchen hasn't finished, if any), Mark
 * served (what the kitchen has ready; gone at once, back if the server refuses) and Collect
 * (while something is due — before, during or after the meal).
 */
export function TableOrderCard({
  order,
  onOpen,
  onAddItems,
  onNewOrder,
  onChange,
  onCollect,
}: {
  order: Order;
  onOpen: () => void;
  onAddItems: () => void;
  onNewOrder: () => void;
  /** Present while a round can still be changed. */
  onChange?: () => void;
  onCollect: () => void;
}) {
  const t = useContent('common');
  const { branch, money, clock, can } = useAdminWorkspace();
  const { showToast } = useToast();
  const serve = useMarkServed();
  const ready = readyRounds(order);
  // The ready rounds served from here: hidden at once (the table reads again after), shown again
  // if the server refuses or another round is ready.
  const readyKey = ready.join(',');
  const [servedKey, setServedKey] = useState<string | null>(null);
  const serving = servedKey === readyKey;
  const markServed = async () => {
    setServedKey(readyKey);
    try {
      // One after another, each answer waited for (mutate only reports the last of several).
      for (const round of ready) {
        await serve.mutateAsync({ branchId: branch.id, orderId: order.id, round });
      }
    } catch {
      setServedKey(null);
      showToast(t('adminHome.queue.failed'), { tone: 'error' });
    }
  };
  const take = can('orders.take');
  const shown = order.items.slice(0, PREVIEW_ITEMS);
  const hidden = order.items.length - shown.length;
  const itemCount = order.items.reduce((n, item) => n + item.quantity, 0);
  const due = dueOn(order);

  return (
    <article className={styles.card}>
      <span className={styles.head}>
        {/* Covers the card (see .open::after), so a tap anywhere opens the details. */}
        <button
          type="button"
          className={styles.open}
          onClick={onOpen}
          aria-label={t('adminTables.detail.order.open', { order: order.id })}
        >
          {t('adminTables.detail.order.title', { order: order.id })}
          {order.token !== undefined && (
            <span className={styles.token}>{t('adminOrder.token', { token: order.token })}</span>
          )}
        </button>
        <StatusPill status={order.status} />
      </span>
      <span className={styles.placed}>
        {t('adminTables.detail.order.placed', {
          name: order.customerName,
          time: clock.dateTime(order.placedAt),
        })}
      </span>
      <span className={styles.items}>
        {shown
          .filter((item) => item.quantity > 0)
          .map((item) => `${item.quantity} × ${item.name}`)
          .join(', ')}
        {hidden > 0 && (
          <span className={styles.more}>{t.plural('adminTables.detail.order.more', hidden)}</span>
        )}
      </span>
      <span className={styles.foot}>
        <span className={styles.count}>{t.plural('adminOrder.itemCount', itemCount)}</span>
        <PaymentBadge status={order.payment.status}>
          {t(`adminDashboard.paymentStatus.${order.payment.status}`)}
        </PaymentBadge>
        <strong className={styles.total}>{money.format(order.total)}</strong>
      </span>
      <span className={styles.actions}>
        {ready.length > 0 && !serving && can('service.respond') && (
          <button
            type="button"
            className={cx(styles.action, styles.serve)}
            onClick={() => void markServed()}
            aria-label={t('adminTables.detail.order.serveLabel', { order: order.id })}
          >
            <Icon name="check" size="xs" />
            {t('adminTables.detail.order.serve')}
          </button>
        )}
        {!take ? null : due > 0 ? (
          <button
            type="button"
            className={styles.action}
            onClick={onAddItems}
            aria-label={t('adminTables.detail.order.addItemsLabel', { order: order.id })}
          >
            <Icon name="plus" size="xs" />
            {t('adminTables.detail.order.addItems')}
          </button>
        ) : (
          <button
            type="button"
            className={styles.action}
            onClick={onNewOrder}
            aria-label={t('adminTables.detail.order.newOrderLabel', { name: order.customerName })}
          >
            <Icon name="plus" size="xs" />
            {t('adminTables.detail.order.newOrder')}
          </button>
        )}
        {take && onChange && (
          <button
            type="button"
            className={styles.action}
            onClick={onChange}
            aria-label={t('adminTables.detail.order.changeLabel', { order: order.id })}
          >
            <Icon name="pencil" size="xs" />
            {t('adminTables.detail.order.change')}
          </button>
        )}
        {due > 0 && can('payments.collect') && (
          <button
            type="button"
            className={cx(styles.action, styles.collect)}
            onClick={onCollect}
            aria-label={t('adminTables.detail.order.collectLabel', { order: order.id })}
          >
            <Icon name="cash" size="xs" />
            {t('adminTables.detail.order.collect')}
          </button>
        )}
      </span>
    </article>
  );
}
