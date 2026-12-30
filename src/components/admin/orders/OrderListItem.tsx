import { useContent } from '@/api/hooks';
import { Icon, StatusPill, useStatusLabel } from '@/components/ui';
import { minutesSince } from '@/lib/adminService';
import { liveRounds, nextAction, readyRoundOf, type OrderAction } from '@/lib/adminOrders';
import { isFinished } from '@/lib/orders';
import type { Order } from '@/types/order';
import { WhereBadge } from '../home/WhereBadge';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { PaymentBadge } from './PaymentBadge';
import styles from './OrderListItem.module.css';
import { useDishStation } from './useDishStation';

/** Dishes named in a row before the remaining count. */
const PREVIEW_ITEMS = 2;

const ACTION_ICONS = { serve: 'check', handOver: 'bag', collect: 'cash' } as const;

/**
 * One order in the list: destination, identity, guest and item preview, clearly labelled
 * timing, order and payment state, total, and the one action it needs next. The row opens it.
 */
export function OrderListItem({
  order,
  now,
  onOpen,
  onAction,
}: {
  order: Order;
  now: Date | null;
  onOpen: () => void;
  onAction: (action: OrderAction) => void;
}) {
  const t = useContent('common');
  const dishStation = useDishStation(order.items);
  const { money, clock, can } = useAdminWorkspace();
  const statusLabel = useStatusLabel();
  // The one action it needs next, if their role here lets them take it.
  const next = nextAction(order);
  const action =
    next && can(next === 'collect' ? 'payments.collect' : 'service.respond') ? next : undefined;
  // More than one round: each round's state (one may be ready while another cooks), and Serve
  // says which round.
  const rounds = liveRounds(order);
  const serveRound = action === 'serve' ? readyRoundOf(order) : undefined;
  const actionText = action
    ? serveRound !== undefined
      ? t('adminOrders.actions.serveRound', { round: serveRound })
      : t(`adminOrders.actions.${action}`)
    : '';
  const shown = order.items.slice(0, PREVIEW_ITEMS);
  const hidden = order.items.length - shown.length;
  // How long it's been open; none once it's finished (or for a time still to come).
  const minutes =
    now && !isFinished(order) && Date.parse(order.placedAt) <= now.getTime()
      ? minutesSince(order.placedAt, now)
      : null;

  const mobileDateTime = (at: string) =>
    now && clock.isSameDay(at, now) ? clock.time(at) : clock.dateTime(at);
  const placedDesktop = [t('adminOrders.row.placedAt', { time: clock.dateTime(order.placedAt) })];
  const placedMobile = [t('adminOrders.row.placedAt', { time: mobileDateTime(order.placedAt) })];
  if (minutes !== null) {
    const age =
      minutes < 1
        ? t('adminHome.queue.age.now')
        : t('adminHome.queue.age.minutes', { count: minutes });
    placedDesktop.push(age);
    placedMobile.push(
      minutes < 1
        ? t('adminHome.queue.age.now')
        : minutes < 60
          ? t('adminHome.queue.age.minutes', { count: minutes })
          : t('adminHome.queue.age.hours', {
              hours: Math.floor(minutes / 60),
              minutes: minutes % 60,
            }),
    );
  }
  const fulfilmentDesktop =
    order.mode === 'takeaway' && order.pickup
      ? t('adminOrders.row.pickupAt', { time: clock.dateTime(order.pickup.at) })
      : order.mode === 'delivery' && order.delivery
        ? t('adminOrders.row.deliveryTo', { area: order.delivery.address.area })
        : null;
  const fulfilmentMobile =
    order.mode === 'takeaway' && order.pickup
      ? t('adminOrders.row.pickupAt', { time: mobileDateTime(order.pickup.at) })
      : fulfilmentDesktop;

  return (
    <li className={styles.row} data-cancelled={order.status === 'cancelled' || undefined}>
      <WhereBadge table={order.table} mode={order.mode} compact />

      <div className={styles.main}>
        {/* Covers the row (see .open::after), so a tap anywhere opens the order. */}
        <button
          type="button"
          className={styles.open}
          onClick={onOpen}
          aria-label={t('adminOrders.row.open', { order: order.id })}
        >
          <span className={styles.id}>
            {t('adminOrders.row.title', { order: order.id })}
            {order.token !== undefined && (
              <span className={styles.token}>{t('adminOrder.token', { token: order.token })}</span>
            )}
            {order.rush && <span className={styles.rush}>{t('adminOrder.rushBadge')}</span>}
            {order.byPhone && <span className={styles.source}>{t('adminOrderPad.phone.tag')}</span>}
            {order.counter && (
              <span className={styles.source}>{t('adminOrderPad.counter.tag')}</span>
            )}
            {order.phoneUnconfirmed && (
              <span className={styles.source}>{t('adminOrder.phoneUnconfirmed')}</span>
            )}
          </span>
          <span className={styles.guest}>{order.customerName}</span>
        </button>
        <p className={styles.items}>
          <span className={styles.itemsLabel}>{t('adminOrders.row.items')}</span>
          {shown.map((item, index) => (
            <span className={styles.item} key={`${item.dishSlug}-${index}`}>
              {item.quantity} × {item.name}
              {dishStation(item) && <span className={styles.station}> {dishStation(item)}</span>}
            </span>
          ))}
          {hidden > 0 && (
            <span className={styles.more}>{t('adminOrders.row.more', { count: hidden })}</span>
          )}
        </p>
        <div className={styles.timing}>
          <p className={`${styles.when} ${styles.desktopOnly}`}>{placedDesktop.join(' · ')}</p>
          <p className={`${styles.when} ${styles.mobileOnly}`}>{placedMobile.join(' · ')}</p>
          {fulfilmentDesktop && (
            <>
              <p className={`${styles.fulfilment} ${styles.desktopOnly}`}>{fulfilmentDesktop}</p>
              <p className={`${styles.fulfilment} ${styles.mobileOnly}`}>{fulfilmentMobile}</p>
            </>
          )}
        </div>
      </div>

      <div className={styles.state}>
        {rounds.length > 1 && order.status !== 'cancelled' ? (
          rounds.map((r) => (
            <StatusPill key={r.number} status={r.status}>
              {t('adminOrders.row.roundChip', { round: r.number, status: statusLabel(r.status) })}
            </StatusPill>
          ))
        ) : (
          <StatusPill status={order.status} />
        )}
        <PaymentBadge status={order.payment.status}>
          {t(`adminDashboard.paymentStatus.${order.payment.status}`)}
        </PaymentBadge>
      </div>

      <strong className={styles.total}>{money.format(order.total)}</strong>

      <div className={styles.end}>
        {action ? (
          <button
            type="button"
            className={styles.action}
            data-action={action}
            onClick={() => onAction(action)}
            aria-label={t('adminOrders.actions.label', { action: actionText, order: order.id })}
          >
            <Icon name={ACTION_ICONS[action]} size="xs" />
            {actionText}
          </button>
        ) : (
          <Icon name="chev" size="xs" className={styles.chev} />
        )}
      </div>
    </li>
  );
}
