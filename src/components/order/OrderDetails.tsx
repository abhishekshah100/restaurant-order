'use client';

import { Suspense } from 'react';
import { Button, StatusPill, Tag, VegMark } from '@/components/ui';
import { PriceSummary } from '@/components/cart/PriceSummary';
import { Breadcrumbs } from '@/components/menu/Breadcrumbs';
import { useBillDownload } from '@/components/admin/payments/PaymentPrint';
import { useBranch, useContent, useRegion } from '@/api/hooks';
import type { ContentMap } from '@/api/queries';
import type { Translator } from '@/api/translator';
import { cx } from '@/lib/cx';
import { useVisitWords } from '@/hooks/useVisitLabel';
import { useOrderTracking } from '@/hooks/useOrderTracking';
import { useToast } from '@/context/ToastContext';
import { amountDue, hasRounds, paidAmount } from '@/lib/lifecycle';
import { isFinished, orderBill, orderPath, unpaidLabel } from '@/lib/orders';
import { itemCount } from '@/lib/pricing';
import type { Order, OrderItem } from '@/types/order';
import { ChangeWindow } from './ChangeWindow';
import { UnavailableNotice } from './UnavailableNotice';
import { FulfilmentCard } from './FulfilmentCard';
import { OrderCancelled } from './OrderCancelled';
import { OrderAgainButton } from './OrderAgainButton';
import { OrderLoading, OrderNotFound, OrderShell } from './OrderShell';
import { useLiveOrder } from './useLiveOrders';
import { useOrderId } from './useOrderId';
import styles from './OrderDetails.module.css';

function PaymentStatusTag({ order }: { order: Order }) {
  const t = useContent('orders');
  switch (order.payment.status) {
    case 'paid':
      return <Tag variant="ok">{t('payment.paid')}</Tag>;
    case 'refunded':
      return <Tag variant="ok">{t('payment.refunded')}</Tag>;
    case 'refund-started':
      return (
        <Tag variant="warn" icon={null}>
          {t('payment.refundStarted')}
        </Tag>
      );
    default:
      return (
        <Tag variant="warn" icon={null}>
          {order.payment.method === 'online'
            ? t('payment.unpaid')
            : t(`payment.${unpaidLabel(order.payment.method)}`)}
        </Tag>
      );
  }
}

function trackLabel(order: Order, t: Translator<ContentMap['orders']>): string {
  if (isFinished(order)) return t('details.viewTimeline');
  return order.etaMinutes
    ? t('details.trackLiveEta', { minutes: order.etaMinutes })
    : t('details.trackLive');
}

/** The item rows of the table: name, options and note; quantity; price. */
function ItemRows({ items }: { items: OrderItem[] }) {
  const { money } = useRegion();
  const t = useContent('orders');
  return (
    <ul className={styles.list}>
      {items.map((item, i) => (
        <li
          key={`${item.dishSlug}-${i}`}
          className={cx(styles.row, item.quantity === 0 && styles.unavailable)}
        >
          <div className={styles.body}>
            <p className={styles.name}>
              <VegMark veg={item.veg} />
              {item.name}
            </p>
            {item.unavailable ? (
              <p className={styles.unavailableNote}>
                {item.quantity === 0
                  ? t('unavailable.item')
                  : t.plural('unavailable.some', item.unavailable)}
              </p>
            ) : null}
            {item.details.length > 0 && (
              <p className={styles.opts}>
                {item.details.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </p>
            )}
            {item.note && <p className={styles.note}>{t('shared.quoted', { text: item.note })}</p>}
          </div>
          <span className={styles.qty}>
            <span className="visually-hidden">{t('details.quantity')}</span>
            <span className="hide-desktop" aria-hidden="true">
              ×{' '}
            </span>
            {item.quantity === 0 ? item.unavailable : item.quantity}
          </span>
          <span className={styles.price}>
            {money.format(
              item.unitPrice * (item.quantity === 0 ? (item.unavailable ?? 0) : item.quantity),
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

function DetailsView({ order }: { order: Order }) {
  const tracking = useOrderTracking();
  const branch = useBranch();
  const { money, clock } = useRegion();
  // The invoice: the same bill staff print from Payments, saved as a PDF.
  const invoice = useBillDownload({ region: branch, money, clock });
  const { showToast } = useToast();
  const t = useContent('orders');
  const common = useContent('common');
  const visitWords = useVisitWords();
  const { payment } = order;
  const bill = orderBill(order, branch);
  const taxed = bill.lines.some((l) => l.id !== 'serviceCharge');
  const method =
    payment.detail ??
    (payment.method === 'online'
      ? common('paymentMethods.online')
      : t(`payment.${unpaidLabel(payment.method)}`));

  return (
    <OrderShell title={t('details.title')} className={styles.layout}>
      <div className={styles.col}>
        <Breadcrumbs
          items={[
            { label: t('shared.myOrders'), href: '/orders/' },
            { label: t('shared.orderRef', { id: order.id }) },
          ]}
        />
        <div className={styles.head}>
          <div className={styles.headText}>
            <div className={styles.titleRow}>
              <h1 className={styles.title}>
                {t.rich(
                  'details.heading',
                  { hidden: (c) => <span className="visually-hidden">{c}</span> },
                  { id: order.id },
                )}
              </h1>
              <StatusPill status={order.status} />
            </div>
            <p className={styles.meta}>
              {t('details.meta', {
                restaurant: branch.name,
                visit: visitWords(order),
                day: clock.date(order.placedAt),
                time: clock.time(order.placedAt),
                name: order.customerName,
              })}
            </p>
          </div>
          {tracking && !(isFinished(order) && order.payment.status !== 'unpaid') && (
            <Button
              href={orderPath(order.id, 'track')}
              variant="secondary"
              size="sm"
              iconStart="clock"
              className={styles.track}
            >
              {trackLabel(order, t)}
            </Button>
          )}
        </div>

        <UnavailableNotice order={order} />
        <ChangeWindow order={order} />

        <section className={cx(styles.card, styles.items)} aria-labelledby="items-heading">
          <h2 id="items-heading" className={styles.itemsTitle}>
            {t('details.items', { count: itemCount(order.items) })}
          </h2>
          <div className={styles.thead} aria-hidden="true">
            <span>{t('details.columns.item')}</span>
            <span>{t('details.columns.qty')}</span>
            <span>{t('details.columns.price')}</span>
          </div>
          {hasRounds(order) ? (
            order.rounds?.map((round) => (
              <section
                key={round.number}
                className={cx(styles.round, round.status === 'cancelled' && styles.cancelled)}
                aria-labelledby={`round-${round.number}`}
              >
                <div className={styles.roundHead}>
                  <h3 id={`round-${round.number}`} className={styles.roundTitle}>
                    {t('rounds.round', { number: round.number })}
                    <span className={styles.roundTime}>{clock.dateTime(round.placedAt)}</span>
                  </h3>
                  <StatusPill status={round.status} className={styles.roundPill} />
                </div>
                <ItemRows items={round.items} />
                {round.kitchenNote && (
                  <p className={styles.roundNote}>
                    {t('rounds.kitchenNote', { text: round.kitchenNote })}
                  </p>
                )}
              </section>
            ))
          ) : (
            <ItemRows items={order.items} />
          )}
          {order.kitchenNote && !hasRounds(order) && (
            <p className={styles.kitchenNote}>
              <span className="t-caption c3">{t('details.kitchenNote')}</span>
              {t('shared.quoted', { text: order.kitchenNote })}
            </p>
          )}
        </section>
      </div>

      <aside className={styles.aside}>
        {order.mode !== 'dineIn' && <FulfilmentCard order={order} />}
        <section className={cx(styles.card, styles.bill)} aria-labelledby="bill-heading">
          <h2 id="bill-heading" className="t-h3">
            {t('details.bill')}
          </h2>
          {branch.tax.taxId && (
            <p className="t-small c3">
              {t('details.taxId', {
                label: t(`details.taxIdLabels.${branch.tax.taxIdKey}`),
                id: branch.tax.taxId,
              })}
            </p>
          )}
          <PriceSummary bill={bill} variant="receipt" totalLabel={t('totals.total')} />
          {/* Billed without tax (the branch had it off): said, not just left out. */}
          {!taxed && <p className={cx('t-small c2', styles.noTax)}>{t('details.noTax')}</p>}
        </section>

        <section className={cx(styles.card, styles.payment)} aria-labelledby="payment-heading">
          <h2 id="payment-heading" className={cx('t-h3', styles.paymentTitle)}>
            {t('payment.title')}
          </h2>
          <dl className={styles.rows}>
            <div className={styles.rowCenter}>
              <dt>{t('shared.status')}</dt>
              <dd>
                <PaymentStatusTag order={order} />
              </dd>
            </div>
            <div>
              <dt>{t('details.method')}</dt>
              <dd>{method}</dd>
            </div>
            {payment.paid !== undefined && payment.status === 'unpaid' && (
              <>
                <div>
                  <dt>{t('payment.paidSoFar')}</dt>
                  <dd>{money.format(paidAmount(order))}</dd>
                </div>
                <div>
                  <dt>{t('payment.stillToPay')}</dt>
                  <dd>{money.format(amountDue(order))}</dd>
                </div>
              </>
            )}
            {payment.transactionRef && (
              <div>
                <dt>{t('details.transactionId')}</dt>
                <dd>{payment.transactionRef}</dd>
              </div>
            )}
            {payment.refundAmount !== undefined && (
              <div>
                <dt>{t('details.refund')}</dt>
                <dd>{money.format(payment.refundAmount)}</dd>
              </div>
            )}
          </dl>
        </section>

        <OrderAgainButton order={order} block className={styles.again} />
        <div className={styles.actions}>
          <Button
            variant="secondary"
            block
            iconStart="receipt"
            loading={invoice.busy}
            onClick={() =>
              invoice
                .download([order])
                .catch(() => showToast(t('details.invoiceFailed'), { tone: 'error' }))
            }
          >
            {t('details.invoice')}
          </Button>
          <Button href="/help/" variant="ghost" block iconStart="flag">
            {t('details.reportIssue')}
          </Button>
        </div>
      </aside>
      {invoice.sheet}
    </OrderShell>
  );
}

/** Order details (15 · w15); the cancelled state (s10 · ws10) for cancelled orders. */
export function OrderDetails() {
  return (
    <Suspense fallback={<DetailsLoading />}>
      <Details />
    </Suspense>
  );
}

/** While the page opens (in the static HTML too). */
function DetailsLoading() {
  const t = useContent('orders');
  return <OrderLoading title={t('details.title')} />;
}

function Details() {
  const t = useContent('orders');
  const id = useOrderId();
  const lookup = useLiveOrder(id);
  if (lookup.state === 'loading') return <OrderLoading title={t('details.title')} />;
  if (lookup.state === 'missing') return <OrderNotFound id={id ?? null} />;
  if (lookup.order.status === 'cancelled') return <OrderCancelled order={lookup.order} />;
  return <DetailsView order={lookup.order} />;
}
