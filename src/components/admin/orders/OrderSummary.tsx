import type { ReactNode } from 'react';
import { useContent } from '@/api/hooks';
import { StatusPill, Tag, VegMark, type TagVariant } from '@/components/ui';
import { amountDue } from '@/lib/lifecycle';
import { orderBill } from '@/lib/orders';
import { formatMobile } from '@/lib/phone';
import type { Order, OrderRound, OrderStatus, RoundStationPart } from '@/types/order';
import { useStationNames } from '../../kitchen/useStationNames';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useDishStation } from './useDishStation';
import { BillSummary, billRows } from '../../cart/PriceSummary';
import { PaymentBadge } from './PaymentBadge';
import { cx } from '@/lib/cx';
import styles from './OrderDetailDialog.module.css';

/** A station's part in the words of the order's own status, and its tag's colour. */
const PART_STATUS: Record<RoundStationPart['status'], { word: OrderStatus; tag: TagVariant }> = {
  new: { word: 'received', tag: 'plain' },
  cooking: { word: 'preparing', tag: 'warn' },
  ready: { word: 'ready', tag: 'ok' },
  handedOver: { word: 'pickedUp', tag: 'ok' },
};

/**
 * Everything on one order, for staff: its kitchen and payment state, where it goes (pickup
 * time, delivery address and rider), each dish with its choices and note (by round, on a
 * running order), with Preparation stations where each dish is made and how far each station
 * is with each round (Kitchen · Preparing, Bar · Ready), the kitchen note, the bill (its total; ⌄ opens each charge: discounts,
 * service charge, taxes, round off), what's paid and still to pay, how it's paid and its
 * progress.
 */
export function OrderSummary({
  order,
  roundActions,
}: {
  order: Order;
  /** What can be done to a round (a running order's): drawn in its heading. */
  roundActions?: (round: OrderRound) => ReactNode;
}) {
  const t = useContent('common');
  const cart = useContent('cart');
  const { money, clock, region } = useAdminWorkspace();
  // The charges on it, as the guest's bill lists them (service charge, taxes, round off).
  const billLines = billRows(orderBill(order, region), { t: cart, money, tax: region.tax });
  const due = amountDue(order);
  const paid = order.total - due;
  const itemCount = order.items.reduce((n, item) => n + item.quantity, 0);
  // Preparation stations (more than one): each dish's station, each round's parts.
  const { stationsOn, prep, prepNameOf } = useStationNames();
  const mainId = prep?.stations.find((s) => s.main)?.id;
  const stationsShown = stationsOn && (prep?.stations.length ?? 0) > 1;
  const stationName = (id: string | undefined) => prepNameOf(id ?? mainId ?? '') ?? '';
  const dishStation = useDishStation(order.items);
  // A running order lists its rounds (when each went to the kitchen, its status, who took it).
  const rounds = (order.rounds ?? []).filter((r) => r.status !== 'cancelled');
  const groups =
    rounds.length > 1
      ? rounds.map((round) => ({ key: `round-${round.number}`, round, items: round.items }))
      : [{ key: 'items', round: undefined, items: order.items }];
  // How far each station is with a round ("Bar · Ready"), with more than one station in it.
  const partsOf = (round: OrderRound | undefined) =>
    stationsShown && round?.stations && round.stations.length > 1 ? round.stations : [];

  return (
    <div className={styles.detail}>
      <div className={styles.statuses}>
        {order.token !== undefined && (
          <Tag variant="plain" icon={null}>
            {t('adminOrder.token', { token: order.token })}
          </Tag>
        )}
        <StatusPill status={order.status} />
        <PaymentBadge status={order.payment.status}>
          {t(`adminDashboard.paymentStatus.${order.payment.status}`)}
        </PaymentBadge>
      </div>

      <Fulfilment order={order} />

      <section className={styles.section} aria-labelledby="order-items">
        <h3 id="order-items" className={styles.heading}>
          {t('adminOrder.items')}
          <span className={styles.headingMeta}>{t.plural('adminOrder.itemCount', itemCount)}</span>
        </h3>
        {groups.map((group) => (
          <div
            key={group.key}
            className={styles.round}
            data-ready={group.round?.status === 'ready' || undefined}
          >
            {group.round && (
              <div className={styles.roundHead}>
                <span className={styles.roundTitle}>
                  {t('adminOrder.round', {
                    round: group.round.number,
                    time: clock.dateTime(group.round.placedAt),
                  })}
                </span>
                <StatusPill status={group.round.status} />
                {roundActions?.(group.round)}
                {group.round.timeline[0]?.note && (
                  <span className={styles.roundNote}>{group.round.timeline[0].note}</span>
                )}
                {group.round.kitchenNote && (
                  <span className={styles.roundKitchen}>
                    {t('adminOrder.roundKitchenNote', { note: group.round.kitchenNote })}
                  </span>
                )}
              </div>
            )}
            {partsOf(group.round ?? rounds[0]).length > 0 && (
              <div className={styles.roundStations} aria-label={t('adminOrder.stations')}>
                {partsOf(group.round ?? rounds[0]).map((part) => (
                  <Tag key={part.id} variant={PART_STATUS[part.status].tag} icon={null}>
                    {t('adminOrder.stationStatus', {
                      station: part.name ?? stationName(part.id),
                      status: t(`orderStatus.${PART_STATUS[part.status].word}`),
                    })}
                  </Tag>
                ))}
              </div>
            )}
            <ul className={styles.items}>
              {group.items.map((item, index) => (
                <li
                  key={`${item.dishSlug}-${index}`}
                  className={cx(styles.item, item.quantity === 0 && styles.itemUnavailable)}
                >
                  <VegMark veg={item.veg} className={styles.veg} />
                  <span className={styles.qty}>
                    {item.quantity === 0 ? item.unavailable : item.quantity}
                  </span>
                  <span className={styles.itemBody}>
                    <span className={styles.itemName}>
                      {item.name}
                      {dishStation(item) && (
                        <span className={styles.itemStation}>{dishStation(item)}</span>
                      )}
                    </span>
                    {item.unavailable ? (
                      <span className={styles.unavailableNote}>
                        {t.plural('adminOrder.unavailable', item.unavailable)}
                      </span>
                    ) : null}
                    {/* details already open with the variant; it stands alone only without them */}
                    {(item.details.length ? item.details : [item.variant])
                      .filter(Boolean)
                      .map((line, i) => (
                        <span key={`${line}-${i}`} className={styles.itemLine}>
                          {line}
                        </span>
                      ))}
                    {item.note && (
                      <span className={styles.itemNote}>
                        {t('adminOrder.itemNote', { note: item.note })}
                      </span>
                    )}
                  </span>
                  <span className={styles.price}>
                    {money.format(
                      item.unitPrice *
                        (item.quantity === 0 ? (item.unavailable ?? 0) : item.quantity),
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      {order.kitchenNote && groups.length === 1 && (
        <p className={styles.kitchenNote}>
          <span className={styles.kitchenLabel}>{t('adminOrder.kitchenNote')}</span>
          {order.kitchenNote}
        </p>
      )}

      <section className={cx(styles.section, styles.billSection)} aria-labelledby="order-bill">
        <h3 id="order-bill" className={styles.heading}>
          {t('adminOrder.bill')}
        </h3>
        <BillSummary
          rows={billLines}
          totalLabel={t('adminOrder.total')}
          total={money.format(order.total)}
          collapsible
        />
        <dl className={styles.bill}>
          {paid > 0 && due > 0 && (
            <div className={styles.row}>
              <dt>{t('adminOrder.paid')}</dt>
              <dd>{money.format(paid)}</dd>
            </div>
          )}
          {due > 0 && (
            <div className={styles.due}>
              <dt>{t('adminOrder.due')}</dt>
              <dd>{money.format(due)}</dd>
            </div>
          )}
          <div className={styles.row}>
            <dt>{t('adminOrder.payment')}</dt>
            <dd>
              {t('adminOrder.paymentLine', {
                method: order.payment.detail ?? t(`paymentMethods.${order.payment.method}`),
                status: t(`adminDashboard.paymentStatus.${order.payment.status}`),
              })}
            </dd>
          </div>
        </dl>
      </section>

      {order.timeline.length > 0 && (
        <section className={styles.section} aria-labelledby="order-progress">
          <h3 id="order-progress" className={styles.heading}>
            {t('adminOrder.progress')}
          </h3>
          <ol className={styles.timeline}>
            {order.timeline.map((event, index) => (
              <li key={`${event.status}-${index}`} className={styles.event}>
                <span className={styles.eventDot} aria-hidden="true" />
                <span className={styles.eventName}>{t(`orderStatus.${event.status}`)}</span>
                <span className={styles.eventTime}>{event.time}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/** Where a takeaway or delivery goes: the pickup time, or the address and rider. */
function Fulfilment({ order }: { order: Order }) {
  const t = useContent('common');
  const { clock, region } = useAdminWorkspace();
  // The customer's number (staff only), to call them or give the rider; said when no code
  // confirmed it.
  const call = order.customerPhone && (
    <>
      <a
        className={cx(styles.whereNote, styles.callLink)}
        href={`tel:${region.mobile.dialCode}${order.customerPhone}`}
      >
        {t('adminOrder.customerPhone', {
          phone: formatMobile(order.customerPhone, region.mobile),
        })}
      </a>
      {order.phoneUnconfirmed && (
        <span className={styles.whereNote}>{t('adminOrder.phoneUnconfirmedHint')}</span>
      )}
    </>
  );
  if (order.mode === 'takeaway' && order.pickup) {
    const time = clock.dateTime(order.pickup.at);
    return (
      <section className={styles.where} aria-label={t('adminOrder.pickupTitle')}>
        <span className={styles.whereTitle}>{t('adminOrder.pickupTitle')}</span>
        <span>
          {order.pickup.asap
            ? t('adminOrder.pickupAsap', { time })
            : t('adminOrder.pickupAt', { time })}
        </span>
        {call}
      </section>
    );
  }
  if (order.mode === 'delivery' && order.delivery) {
    const { address, rider } = order.delivery;
    return (
      <section className={styles.where} aria-label={t('adminOrder.deliveryTitle')}>
        <span className={styles.whereTitle}>{t('adminOrder.deliveryTitle')}</span>
        <span>{[address.line, address.area].join(', ')}</span>
        {call}
        {address.landmark && (
          <span className={styles.whereNote}>
            {t('adminOrder.landmark', { landmark: address.landmark })}
          </span>
        )}
        {address.instructions && (
          <span className={styles.whereNote}>
            {t('adminOrder.deliveryInstructions', { instructions: address.instructions })}
          </span>
        )}
        {rider && (
          <span className={styles.whereNote}>
            {t('adminOrder.rider', { name: rider.name, phone: rider.phone })}
          </span>
        )}
      </section>
    );
  }
  return null;
}
