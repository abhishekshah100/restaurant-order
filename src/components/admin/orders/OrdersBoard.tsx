'use client';

import dynamic from 'next/dynamic';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useBranchOrders, useContent } from '@/api/hooks';
import { useMarkServed } from '@/api/mutations';
import { Button, Chip, EmptyState, Icon, SearchField } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useAskedParam } from '@/hooks/useAskedParam';
import { useNow } from '@/hooks/useNow';
import { useQueryParam } from '@/hooks/useQueryParam';
import { orderHistoryPath, ordersPath } from '@/lib/adminNav';
import {
  ORDER_VIEWS,
  filterOrders,
  modeCounts,
  editableRound,
  parseView,
  readyRoundOf,
  todayTotals,
  viewCounts,
  type ModeFilter,
  type OrderAction,
  type OrderView,
} from '@/lib/adminOrders';
import { planModeFilters } from '@/lib/adminPlan';
import { cx } from '@/lib/cx';
import type { Order } from '@/types/order';
import { CounterSaleButton } from '../orderPad/CounterSaleButton';
import type { PadTarget } from '../orderPad/OrderPad';
import { PhoneOrderButton } from '../orderPad/PhoneOrderButton';
import { HistoryButton } from '../HistoryButton';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import type { OrderDialogView } from './OrderDetailDialog';
import { OrderListItem } from './OrderListItem';
import styles from './OrdersBoard.module.css';

// Popups: each downloaded the first time it opens.
const OrderPad = dynamic(() => import('../orderPad/OrderPad').then((m) => m.OrderPad), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const OrderDetailDialog = dynamic(
  () => import('./OrderDetailDialog').then((m) => m.OrderDetailDialog),
  {
    ssr: false,
    loading: () => <LoadingSignal />,
  },
);

/** Ages ("12 min ago") move on this often. */
const AGE_REFRESH_MS = 20_000;

/**
 * /admin/dashboard/orders/ (and its ready/ and unpaid/ pages): today's orders across dine-in,
 * takeaway and delivery, with earlier bills still to collect (earlier days are in Orders ›
 * History, a button away). Today's totals; a status view (in the address); type and search
 * filters; a row per order with the action it needs next (Mark served, Handed over, Collect);
 * and the order itself — collect payment, add items, cancel. Read from GET
 * /admin/branches/:branchId/orders, polled every 15 s.
 */
export function OrdersBoard({ routeView }: { routeView?: OrderView }) {
  // The ready/ and unpaid/ pages open on their view; switching goes to ?view= on this page.
  const t = useContent('common');
  const router = useRouter();
  const { branch, money, clock } = useAdminWorkspace();
  const now = useNow(AGE_REFRESH_MS);
  const today = clock.dayKey(now ?? new Date());
  // Today's live list everyone shares (polled).
  const orders = useBranchOrders(branch.id);
  const queryView = useQueryParam('view');
  const view = queryView !== null || !routeView ? parseView(queryView) : routeView;
  const [mode, setMode] = useState<ModeFilter>('all');
  // Takeaway and delivery chips only where the package has them.
  const modeFilters = planModeFilters(branch);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<{ id: string; view: OrderDialogView } | null>(null);
  // From an alert's Open: that order at once.
  useAskedParam('order', (id) => setOpen({ id, view: 'details' }));
  const [pad, setPad] = useState<PadTarget | null>(null);
  const { showToast } = useToast();
  const serve = useMarkServed();

  const goTo = (next: OrderView) => router.replace(ordersPath(next), { scroll: false });

  const onAction = (order: Order, action: OrderAction) => {
    if (action === 'collect') {
      setOpen({ id: order.id, view: 'collect' });
      return;
    }
    // An order of several rounds serves the round that's ready (a later one may still cook).
    const round = readyRoundOf(order);
    serve.mutate(
      { branchId: branch.id, orderId: order.id, ...(round !== undefined ? { round } : {}) },
      { onError: () => showToast(t('adminOrders.failed'), { tone: 'error' }) },
    );
  };

  const history = (
    <HistoryButton href={orderHistoryPath()} label={t('adminOrders.historyButton')} />
  );
  let content;
  if (orders.data) {
    const all = orders.data.orders;
    // The list also has yesterday's bills still to pay (listed, under Unpaid); the totals are
    // today's own.
    const totals = todayTotals(all.filter((o) => clock.dayKey(o.placedAt) === today));
    const listed = filterOrders(all, { view, mode, query });
    const byView = viewCounts(all, { mode, query });
    const byMode = modeCounts(all, { view, query });
    // Looked up on every poll, so an open order shows its latest state.
    const openOrder = open ? all.find((o) => o.id === open.id) : undefined;

    content = (
      <>
        <dl className={styles.totals} aria-label={t('adminOrders.today.label')}>
          <div className={styles.total}>
            <dt>{t('adminOrders.today.orders')}</dt>
            <dd>{totals.count}</dd>
          </div>
          <div className={styles.total}>
            <dt>{t('adminOrders.today.sales')}</dt>
            <dd>{money.format(totals.sales)}</dd>
          </div>
          <div className={cx(styles.total, totals.toCollect > 0 && styles.toCollect)}>
            <dt>{t('adminOrders.today.toCollect')}</dt>
            <dd>{money.format(totals.toCollect)}</dd>
          </div>
        </dl>

        {/* The views on the left; new sales, phone orders and Order history at the row's end. */}
        <div className={styles.viewsRow}>
          <div className={styles.views} role="group" aria-label={t('adminOrders.views.label')}>
            {ORDER_VIEWS.map((v) => (
              <Chip key={v} pressed={view === v} count={byView[v]} onClick={() => goTo(v)}>
                {t(`adminOrders.views.${v}`)}
              </Chip>
            ))}
          </div>
          <div className={styles.rowActions}>
            <CounterSaleButton />
            <PhoneOrderButton />
            {history}
          </div>
        </div>

        <section className={styles.panel} aria-label={t(`adminOrders.views.${view}`)}>
          <div className={styles.tools}>
            <SearchField
              value={query}
              onChange={setQuery}
              label={t('adminOrders.search')}
              placeholder={t('adminOrders.search')}
              className={styles.search}
            />
            <div className={styles.modes} role="group" aria-label={t('adminOrders.modes.label')}>
              {modeFilters.map((m) => (
                <Chip key={m} pressed={mode === m} count={byMode[m]} onClick={() => setMode(m)}>
                  {m === 'all' ? t('adminOrders.modes.all') : t(`modes.${m}`)}
                </Chip>
              ))}
            </div>
          </div>

          {listed.length > 0 ? (
            <ul className={styles.list}>
              {listed.map((order) => (
                <OrderListItem
                  key={order.id}
                  order={order}
                  now={now}
                  onOpen={() => setOpen({ id: order.id, view: 'details' })}
                  onAction={(action) => onAction(order, action)}
                />
              ))}
            </ul>
          ) : (
            <div className={styles.empty}>
              <span className={styles.emptyIcon} aria-hidden="true">
                <Icon name="receipt" size="md" />
              </span>
              <p className={styles.emptyTitle}>{t('adminOrders.empty.title')}</p>
              <p className={styles.emptyBody}>
                {query.trim()
                  ? t('adminOrders.empty.search', { query: query.trim() })
                  : t(`adminOrders.empty.${view}`)}
              </p>
            </div>
          )}
        </section>

        {openOrder && (
          <OrderDetailDialog
            order={openOrder}
            initialView={open?.view}
            onClose={() => setOpen(null)}
            onAddItems={(order) => {
              setOpen(null);
              if (order.table !== undefined) setPad({ kind: 'add', table: order.table, order });
            }}
            onNewOrder={(order) => {
              setOpen(null);
              if (order.table !== undefined) {
                setPad({ kind: 'new', table: order.table, guest: order.customerName });
              }
            }}
            onChangeItems={(order, number) => {
              // The round asked for (an order of several), else the one still changeable.
              const round =
                number !== undefined
                  ? order.rounds?.find((r) => r.number === number)
                  : (editableRound(order) ?? undefined);
              if (!round) return;
              setOpen(null);
              setPad(
                order.mode === 'dineIn'
                  ? { kind: 'edit', table: order.table, order, round }
                  : {
                      kind: 'edit',
                      mode: order.mode,
                      ...(order.delivery ? { area: order.delivery.address.area } : {}),
                      order,
                      round,
                    },
              );
            }}
          />
        )}
        {pad && <OrderPad target={pad} onClose={() => setPad(null)} />}
      </>
    );
  } else if (orders.isError) {
    content = (
      <EmptyState
        icon="wifioff"
        tone="err"
        title={t('adminHome.error.title')}
        className={styles.state}
        actions={
          <Button iconStart="refresh" loading={orders.isFetching} onClick={() => orders.refetch()}>
            {t('adminHome.error.retry')}
          </Button>
        }
      >
        {t('adminHome.error.body')}
      </EmptyState>
    );
  } else {
    content = (
      <div className={styles.skeleton} role="status" aria-label={t('adminOrders.loading')} />
    );
  }

  return (
    <div className={styles.page}>
      {/* The bar above already names the page; the heading is for screen readers. */}
      <h1 className="visually-hidden">{t('adminOrders.title')}</h1>
      {/* Loading or failed: Order history stays reachable above. */}
      {!orders.data && <div className={styles.toolbar}>{history}</div>}
      {content}
    </div>
  );
}
