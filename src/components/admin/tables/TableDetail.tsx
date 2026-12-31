'use client';

import dynamic from 'next/dynamic';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import Link from 'next/link';
import { useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { ApiError } from '@/api/client';
import { useContent, useTableDetail } from '@/api/hooks';
import { useMarkServed } from '@/api/mutations';
import { useToast } from '@/context/ToastContext';
import { Banner, Button, EmptyState, Icon } from '@/components/ui';
import { useHydrated } from '@/hooks/useHydrated';
import { useNow } from '@/hooks/useNow';
import { useQueryParam } from '@/hooks/useQueryParam';
import { ADMIN_LINKS, floorPath, settingsPath, tableHistoryPath } from '@/lib/adminNav';
import { legendOf, paidSince } from '@/lib/adminTables';
import { cx } from '@/lib/cx';
import { dueOn, editableRound, readyRounds, roundChangeable } from '@/lib/adminOrders';
import type { AdminTableDetail } from '@/types/admin';
import type { Order } from '@/types/order';
import type { PadTarget } from '../orderPad/padTarget';
import type { OrderDialogView } from '../orders/OrderDetailDialog';
import type { EditorTarget } from '../reservations/ReservationEditor';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { DepositLeft } from '../reservations/DepositLeft';
import { TableBookings } from './TableBookings';
import { hasFeature } from '@/lib/adminPlan';
import { TableOrderCard } from './TableOrderCard';
import { TableRequests } from './TableRequests';
import { TableNoteCard } from './TableNoteCard';
import { TableWaiterLine } from './TableWaiterLine';
import { useSeatedLabel } from './useSeatedLabel';
import { CleanTableButton } from './CleanTableButton';
import { useFreeWithUndo } from './FreeTableButton';
import { usePaymentPrint } from '../payments/PaymentPrint';
import styles from './TableDetail.module.css';
import tones from './tableTones.module.css';
import { ShellBack } from '@/components/admin/shell/ShellBack';

// Popups: each downloaded the first time it opens.
const OrderPad = dynamic(() => import('../orderPad/OrderPad').then((m) => m.OrderPad), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const OrderDetailDialog = dynamic(
  () => import('../orders/OrderDetailDialog').then((m) => m.OrderDetailDialog),
  {
    ssr: false,
    loading: () => <LoadingSignal />,
  },
);
const ReservationEditor = dynamic(
  () => import('../reservations/ReservationEditor').then((m) => m.ReservationEditor),
  {
    ssr: false,
    loading: () => <LoadingSignal />,
  },
);
const FreeTableDialog = dynamic(() => import('./FreeTableDialog').then((m) => m.FreeTableDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const MoveTableDialog = dynamic(() => import('./MoveTableDialog').then((m) => m.MoveTableDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const TableQrDialog = dynamic(() => import('./qr/TableQrDialog').then((m) => m.TableQrDialog), {
  ssr: false,
  loading: () => <LoadingSignal />,
});
const TableCollectDialog = dynamic(
  () => import('./TableCollectDialog').then((m) => m.TableCollectDialog),
  {
    ssr: false,
    loading: () => <LoadingSignal />,
  },
);

/** Seated time and request ages move on this often. */
const AGE_REFRESH_MS = 20_000;

/**
 * /admin/dashboard/tables/view/?table=5: one table (`tablePath`). One static page reads the
 * number from the address, so a table added in Settings › Floor plan opens without a new build.
 * Where it is and its state, what's open at it (orders, still to pay, seated for), today's
 * bookings with Seat, its open requests with Done, and its open orders, newest first; an order
 * opens with everything on it. Order history opens the table's past orders (tables/history/).
 * Reserve books it. Read from GET
 * /admin/branches/:branchId/tables/:table, polled every 15 s.
 */
export function TableDetail() {
  const hydrated = useHydrated();
  const raw = useQueryParam('table');
  // Undefined while the prerendered page hydrates (no address yet); null for no such number.
  const table = !hydrated ? undefined : raw && /^\d{1,4}$/.test(raw) ? Number(raw) : null;
  return <TableDetailFor table={table} />;
}

function TableDetailFor({ table }: { table: number | null | undefined }) {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const detail = useTableDetail(typeof table === 'number' ? branch.id : undefined, table ?? 0);
  const now = useNow(AGE_REFRESH_MS);

  let content;
  if (detail.data) {
    content = <TableContent detail={detail.data} now={now} />;
  } else if (table === null || (detail.error instanceof ApiError && detail.error.status === 404)) {
    content = (
      <EmptyState
        icon="table"
        title={t('adminTables.detail.notFound.title')}
        className={styles.state}
      >
        {t('adminTables.detail.notFound.body', { table: table ?? '' })}
      </EmptyState>
    );
  } else if (detail.isError) {
    content = (
      <EmptyState
        icon="wifioff"
        tone="err"
        title={t('adminTables.error.title')}
        className={styles.state}
        actions={
          <Button iconStart="refresh" loading={detail.isFetching} onClick={() => detail.refetch()}>
            {t('adminTables.error.retry')}
          </Button>
        }
      >
        {t('adminTables.error.body')}
      </EmptyState>
    );
  } else {
    content = (
      <div className={styles.skeleton} role="status" aria-label={t('adminTables.detail.loading')} />
    );
  }

  return (
    <div className={styles.page}>
      <ShellBack
        href={detail.data ? floorPath(detail.data.floor.id) : ADMIN_LINKS.tables}
        label={t('adminTables.detail.back')}
      />
      {content}
    </div>
  );
}

function TableContent({ detail, now }: { detail: AdminTableDetail; now: Date | null }) {
  const t = useContent('common');
  const { branch, region, money, clock, can, isOff } = useAdminWorkspace();
  const seatedLabel = useSeatedLabel();
  const freeTable = useFreeWithUndo();
  const serve = useMarkServed();
  const { showToast } = useToast();
  const print = usePaymentPrint();
  // "Collect and free": the table is freed once its bill is collected.
  const [freeAfterCollect, setFreeAfterCollect] = useState(false);
  const [open, setOpen] = useState<{ id: string; view: OrderDialogView } | null>(null);
  const [pad, setPad] = useState<PadTarget | null>(null);
  const [collectingTable, setCollectingTable] = useState(false);
  const [freeing, setFreeing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [showingQr, setShowingQr] = useState(false);
  const [booking, setBooking] = useState<EditorTarget | null>(null);
  // Looked up on every poll, so an open order shows its latest state.
  const openOrder = open ? detail.orders.find((order) => order.id === open.id) : undefined;
  const addItems = (order: Order) => {
    setOpen(null);
    setPad({ kind: 'add', table: detail.table, order });
  };
  /** A paid order's guest orders more: a new bill at this table, in their name. */
  const newOrderFor = (order: Order) => {
    setOpen(null);
    setPad({ kind: 'new', table: detail.table, guest: order.customerName });
  };
  /** Changing a round the kitchen hasn't started (that one, else the latest); undefined when none. */
  const changeItems = (order: Order, number?: number) => {
    const named = number === undefined ? undefined : order.rounds?.find((r) => r.number === number);
    const round = named && roundChangeable(order, named) ? named : editableRound(order);
    if (!round) return undefined;
    return () => {
      setOpen(null);
      setPad({ kind: 'edit', table: detail.table, order, round });
    };
  };
  const seated = seatedLabel(detail.seatedAt, now);
  // The one bill still open here, if just one: the top button adds a round to it.
  const owing = detail.orders.filter((o) => dueOn(o) > 0);
  const roundFor = owing.length === 1 ? owing[0] : undefined;
  // Its open bills to print (each order's receipt once all are paid).
  const toPrint = owing.length > 0 ? owing : detail.orders;
  // Paid and still seated: freeing is the next step, so it's the main button (with Undo).
  const paidHere = detail.status === 'paidSeated' && can('service.respond');
  const cleaning = region.ordering.cleanTables !== false;
  // Free from the top row: with an order still open the dialog asks (collect and free while it
  // owes, or the food isn't served yet), else one tap with Undo.
  const startFree = () =>
    detail.due > 0 || detail.orders.length > 0 ? setFreeing(true) : freeTable(detail.table);
  // Everything the kitchen has ready here: two or more are served in one tap.
  const toServe = detail.orders.flatMap((o) => readyRounds(o).map((round) => ({ o, round })));
  const [servingAll, setServingAll] = useState(false);
  const serveAll = async () => {
    setServingAll(true);
    try {
      // One after another, each answer waited for (mutate only reports the last of several).
      for (const { o, round } of toServe) {
        await serve.mutateAsync({ branchId: branch.id, orderId: o.id, round });
      }
    } catch {
      showToast(t('adminHome.queue.failed'), { tone: 'error' });
    }
    setServingAll(false);
  };

  return (
    <>
      <section
        className={cx(styles.hero, tones[legendOf(detail.status)])}
        data-state={legendOf(detail.status)}
        aria-labelledby="table-title"
      >
        <span className={styles.badge} aria-hidden="true">
          {detail.table}
        </span>
        <div className={styles.heading}>
          <h1 id="table-title" className={styles.title}>
            {t('adminTables.detail.title', { table: detail.table })}
          </h1>
          <p className={styles.where}>
            {t('adminTables.detail.where', {
              floor: detail.floor.name,
              seats: t.plural('adminTables.seats', detail.seats),
            })}
          </p>
          {/* Waiters' sections: the package's Assign waiters. */}
          {hasFeature(branch, 'assignWaiter') && <TableWaiterLine detail={detail} />}
          <span className={styles.statusRow}>
            <span className={styles.status}>
              <span className={styles.dot} aria-hidden="true" />
              {t(`adminTables.status.${detail.status}`)}
            </span>
            {!detail.disabled && !isOff('reservations') && can('reservations.manage') && (
              <button
                type="button"
                className={styles.free}
                onClick={() => setBooking({ kind: 'new', table: detail.table })}
              >
                <Icon name="calendar" size="xs" />
                {t('adminTables.detail.reserve')}
              </button>
            )}
            {can('tables.manage', 'tables.qr') && (
              <button type="button" className={styles.free} onClick={() => setShowingQr(true)}>
                <Icon name="qr" size="xs" />
                {t('adminQr.tableButton')}
              </button>
            )}
            <Link href={tableHistoryPath(detail.table)} className={styles.free}>
              <Icon name="history" size="xs" />
              {t('adminTables.detail.history.action')}
            </Link>
            {/* Guests to another free table (the server's: the mock can't move them). */}
            {isBackendEnabled() &&
              can('tables.move') &&
              detail.status !== 'available' &&
              detail.status !== 'cleaning' &&
              detail.status !== 'reserved' &&
              detail.status !== 'outOfService' && (
                <button type="button" className={styles.free} onClick={() => setMoving(true)}>
                  <Icon name="swap" size="xs" />
                  {t('adminTables.detail.move.action')}
                </button>
              )}
            {can('service.respond') &&
              !paidHere &&
              detail.status !== 'available' &&
              detail.status !== 'cleaning' &&
              detail.status !== 'reserved' &&
              detail.status !== 'outOfService' && (
                <button type="button" className={styles.free} onClick={startFree}>
                  <Icon name="check" size="xs" />
                  {t('adminTables.detail.free.action')}
                </button>
              )}
            {detail.status === 'cleaning' && (
              <CleanTableButton table={detail.table} className={styles.free} />
            )}
          </span>
        </div>
        {paidHere ? (
          <div className={cx(styles.takeOrder, styles.takeOrderPair)}>
            <Button size="sm" iconStart="check" onClick={() => freeTable(detail.table)}>
              {t('adminTables.detail.free.confirm')}
            </Button>
            {cleaning && (
              <Button size="sm" variant="secondary" onClick={() => freeTable(detail.table, true)}>
                {t('adminTables.detail.free.andClean')}
              </Button>
            )}
            {!detail.disabled && can('orders.take') && (
              <Button
                size="sm"
                variant="secondary"
                iconStart="plus"
                onClick={() => setPad({ kind: 'new', table: detail.table })}
              >
                {t('adminTables.detail.newOrder')}
              </Button>
            )}
          </div>
        ) : (
          !detail.disabled &&
          can('orders.take') &&
          (roundFor ? (
            // One unpaid bill: more food goes on it (audit 3d); a separate bill is the second choice.
            <div className={cx(styles.takeOrder, styles.takeOrderPair)}>
              <Button
                size="sm"
                iconStart="plus"
                meta={`#${roundFor.id}`}
                onClick={() => addItems(roundFor)}
              >
                {t('adminTables.detail.order.addItems')}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setPad({ kind: 'new', table: detail.table })}
              >
                {t('adminTables.detail.newOrder')}
              </Button>
            </div>
          ) : (
            <Button
              size="sm"
              iconStart="plus"
              className={styles.takeOrder}
              onClick={() => setPad({ kind: 'new', table: detail.table })}
            >
              {/* With orders open, a new one is a separate bill; Add round goes on an order's own. */}
              {detail.orders.length > 0
                ? t('adminTables.detail.newOrder')
                : t('adminTables.detail.takeOrder')}
            </Button>
          ))
        )}
        {toPrint.length > 0 && (
          <div className={cx(styles.collectTable, styles.takeOrderPair)}>
            {detail.due > 0 && can('payments.collect') && (
              <Button
                size="sm"
                variant="secondary"
                iconStart="cash"
                onClick={() => setCollectingTable(true)}
              >
                {/* Each order is its own bill (its card's Collect); several: one guest pays them all. */}
                {owing.length > 1
                  ? t('adminTables.detail.payTogether', { amount: money.format(detail.due) })
                  : t('adminTables.detail.collectTable', { amount: money.format(detail.due) })}
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              iconStart="receipt"
              onClick={() => print.bill(toPrint)}
            >
              {t('adminPayments.due.printBill')}
            </Button>
          </div>
        )}
        <dl className={styles.stats} aria-label={t('adminTables.detail.stats.label')}>
          <div className={styles.stat}>
            <dt>{t('adminTables.detail.stats.orders')}</dt>
            <dd>{detail.orderCount}</dd>
          </div>
          <div className={styles.stat}>
            <dt>{t('adminTables.detail.stats.due')}</dt>
            <dd>{money.format(detail.due)}</dd>
          </div>
          {seated && (
            <div className={styles.stat}>
              <dt>{t('adminTables.detail.stats.seated')}</dt>
              <dd>{seated}</dd>
            </div>
          )}
        </dl>
      </section>
      {detail.disabled && (
        <Banner
          tone="info"
          icon="lock"
          className={styles.outOfService}
          action={
            <Link href={settingsPath('floor-plan')} className={styles.outOfServiceLink}>
              {t('adminTables.detail.outOfService.link')}
            </Link>
          }
        >
          <strong>{t('adminTables.detail.outOfService.title')}</strong>{' '}
          {t('adminTables.detail.outOfService.body')}
        </Banner>
      )}

      {/* What's left of their deposit: once they've paid here, to refund or keep. */}
      {detail.due === 0 &&
        detail.reservations.map((r) => (
          <DepositLeft key={r.id} booking={r} done={paidSince(detail, r.seatedAt)} />
        ))}

      <TableNoteCard detail={detail} />

      {detail.reservations.length > 0 && (
        <TableBookings
          reservations={detail.reservations}
          now={(now ?? new Date(detail.generatedAt)).getTime()}
          onEdit={setBooking}
        />
      )}

      {detail.requests.length > 0 && <TableRequests requests={detail.requests} now={now} />}

      <section className={styles.panel} aria-labelledby="orders-title">
        <header className={styles.panelHead}>
          <h2 id="orders-title" className={styles.panelTitle}>
            {t('adminTables.detail.orders.title')}
          </h2>
          <p className={styles.panelSubtitle}>{t('adminTables.detail.orders.subtitle')}</p>
          {(toServe.length > 1 || servingAll) && can('service.respond') && (
            <Button
              size="sm"
              iconStart="check"
              className={styles.serveAll}
              loading={servingAll}
              aria-label={t('adminTables.detail.serveAllLabel', { table: detail.table })}
              onClick={() => void serveAll()}
            >
              {t('adminTables.detail.serveAll', { count: toServe.length })}
            </Button>
          )}
        </header>
        {detail.orders.length > 0 ? (
          <ul className={styles.orders}>
            {detail.orders.map((order) => (
              <li key={order.id}>
                <TableOrderCard
                  order={order}
                  onOpen={() => setOpen({ id: order.id, view: 'details' })}
                  onAddItems={() => addItems(order)}
                  onNewOrder={() => newOrderFor(order)}
                  onChange={changeItems(order)}
                  onCollect={() => setOpen({ id: order.id, view: 'collect' })}
                />
              </li>
            ))}
          </ul>
        ) : (
          <div className={styles.empty}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <Icon name="check" size="md" />
            </span>
            <p className={styles.emptyTitle}>{t('adminTables.detail.empty.title')}</p>
            <p className={styles.emptyBody}>
              {detail.status === 'reserved' && detail.booking
                ? t('adminTables.detail.empty.reserved', {
                    name: detail.booking.guestName,
                    time: clock.dateTime(detail.booking.at),
                  })
                : detail.disabled
                  ? t('adminTables.detail.empty.outOfService')
                  : detail.status === 'paidSeated'
                    ? t('adminTables.detail.empty.paidSeated')
                    : detail.status === 'cleaning'
                      ? t('adminTables.detail.empty.cleaning')
                      : t('adminTables.detail.empty.body')}
            </p>
          </div>
        )}
      </section>

      {openOrder && (
        <OrderDetailDialog
          order={openOrder}
          initialView={open?.view}
          onClose={() => setOpen(null)}
          onAddItems={addItems}
          onNewOrder={newOrderFor}
          onChangeItems={(order, round) => changeItems(order, round)?.()}
        />
      )}
      {pad && <OrderPad target={pad} onClose={() => setPad(null)} />}
      {collectingTable && (
        <TableCollectDialog
          detail={detail}
          thenFree={freeAfterCollect}
          onClose={() => {
            setCollectingTable(false);
            setFreeAfterCollect(false);
          }}
        />
      )}
      {freeing && (
        <FreeTableDialog
          detail={detail}
          onCollect={() => {
            setFreeing(false);
            setFreeAfterCollect(true);
            setCollectingTable(true);
          }}
          onClose={() => setFreeing(false)}
        />
      )}
      {moving && <MoveTableDialog detail={detail} onClose={() => setMoving(false)} />}
      {showingQr && <TableQrDialog table={detail.table} onClose={() => setShowingQr(false)} />}
      {booking && <ReservationEditor target={booking} onClose={() => setBooking(null)} />}
      {print.sheet}
    </>
  );
}
