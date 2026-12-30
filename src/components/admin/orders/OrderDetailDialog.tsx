'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { isBackendEnabled } from '@/api/backend';
import { isApiError } from '@/api/client';
import { useContent } from '@/api/hooks';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import {
  useCancelByStaff,
  useCancelRound,
  useCollectPayment,
  useMarkServed,
  useSetRush,
} from '@/api/mutations';
import { Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import {
  canHandOver,
  dueOn,
  editableRound,
  isFreeBill,
  liveRounds,
  roundOpenForStaff,
} from '@/lib/adminOrders';
import { paidAmount } from '@/lib/lifecycle';
import { newEntryId } from '@/lib/inventory';
import { isFinished } from '@/lib/orders';
import type { CancelReason } from '@/types/admin';
import type { Order, OrderRound } from '@/types/order';
import { hasFeature } from '@/lib/adminPlan';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useTicketPrints } from '../shell/TicketPrints';
import { useReceiptAfterCollect } from '../shell/ReceiptPrints';
import { usePaymentPrint } from '../payments/PaymentPrint';
import { useCollectChoice } from '../payments/CollectFields';
import { CollectScreen } from '../payments/CollectScreen';
import { DiscountPanel } from '../payments/DiscountPanel';
import screen from '../payments/CollectScreen.module.css';
import { usePaymentText } from '../payments/usePaymentText';
import { CancelOrderView } from './OrderActionViews';
import { OrderSummary } from './OrderSummary';
import styles from './OrderDetailDialog.module.css';

export type OrderDialogView = 'details' | 'collect' | 'cancel' | 'cancelRound' | 'editDetails';

// A phone order's details form: downloaded the first time Edit details is opened.
const EditOrderDetails = dynamic(
  () => import('./EditOrderDetails').then((m) => m.EditOrderDetails),
  { ssr: false, loading: () => <LoadingSignal /> },
);

/**
 * One order for staff, with what can be done to it: Mark served / Handed over when it's ready
 * (on an order of several rounds, each ready round has its own Serve round N, outlined in green),
 * Collect payment whenever something is due (before, during or after the meal), Add round to a
 * dine-in order still to pay (a running tab: same bill, a new ticket for the kitchen) or New
 * order once it's paid in full (a new bill at the same table), Change items the kitchen hasn't
 * finished (when the page offers them), Edit details on a phone order (name, number, pickup
 * time or address, until it's picked up or delivered), and
 * Rush (the kitchen takes it first) and Cancel while it isn't finished. Collecting and
 * cancelling open their own step in the dialog (how they paid; why it's cancelled), with Back
 * to the order.
 */
interface OrderDetailDialogProps {
  order: Order | undefined;
  onClose: () => void;
  /** Opens the order pad on this order; Add round shows only with it. */
  onAddItems?: (order: Order) => void;
  /** Opens the order pad for a new order at the order's table, for the same guest. */
  onNewOrder?: (order: Order) => void;
  /**
   * Opens the order pad on a round the kitchen hasn't started (that one, else the latest);
   * Change needs it.
   */
  onChangeItems?: (order: Order, round?: number) => void;
  /** The step it opens on (Collect from a list's quick action). */
  initialView?: OrderDialogView;
}

export function OrderDetailDialog({ order, ...props }: OrderDetailDialogProps) {
  if (!order) return null;
  return <OrderDialog key={order.id} order={order} {...props} />;
}

function OrderDialog({
  order,
  onClose,
  onAddItems,
  onNewOrder,
  onChangeItems,
  initialView = 'details',
}: OrderDetailDialogProps & { order: Order }) {
  const t = useContent('common');
  const { branch, money, clock, can } = useAdminWorkspace();
  const { showToast } = useToast();
  const { waiveLimit } = usePaymentText();
  const serve = useMarkServed();
  const collect = useCollectPayment();
  const cancel = useCancelByStaff();
  const cancelRound = useCancelRound();
  // The round being taken back (Cancel round).
  const [roundToCancel, setRoundToCancel] = useState<number | null>(null);
  const rush = useSetRush();
  const [view, setView] = useState<OrderDialogView>(initialView);
  const choice = useCollectChoice([order]);
  // One id while the dialog is open: pressed again after a lost answer, it's the same payment.
  const [entryId] = useState(newEntryId);
  const receipt = useReceiptAfterCollect();
  const [reason, setReason] = useState<CancelReason>('outOfStock');

  const due = dueOn(order);
  const finished = isFinished(order);
  const failed = () => showToast(t('adminOrder.failed'), { tone: 'error' });
  const collectFailed = (error: unknown) =>
    isApiError(error, 'nothing_to_pay')
      ? showToast(t('adminPayments.nothingToPay'), { tone: 'error' })
      : isApiError(error, 'entry_changed')
        ? showToast(
            t('adminPayments.collect.recorded', { amount: money.format(error.body?.amount ?? 0) }),
            { tone: 'error' },
          )
        : isApiError(error, 'bill_changed')
          ? showToast(
              t('adminPayments.collect.billChanged', {
                amount: money.format(error.body?.due ?? 0),
              }),
              { tone: 'error' },
            )
          : isApiError(error, 'waive_limit')
            ? showToast(waiveLimit(error.body), { tone: 'error' })
            : failed();
  const tickets = useTicketPrints();
  // The bill (a receipt once it's paid), from here as on Payments.
  const print = usePaymentPrint();
  const target = { branchId: branch.id, orderId: order.id };

  let title = t('adminOrder.title', { order: order.id });
  let description: string | undefined = t('adminOrder.subtitle', {
    name: order.customerName,
    where:
      order.mode === 'dineIn' && order.table !== undefined
        ? t('adminHome.queue.where.table', { table: order.table })
        : t(`modes.${order.mode}`),
    time: clock.dateTime(order.placedAt),
  });
  // From an earlier day: only settled (served, paid), never changed, added to or cancelled.
  const past = clock.dayKey(order.placedAt) < clock.dayKey(new Date());
  // An order of several rounds: a ready round is served from its own heading.
  const severalRounds = liveRounds(order).length > 1;
  const roundActions = (round: OrderRound) =>
    severalRounds && round.status === 'ready' && can('service.respond') ? (
      <span className={styles.roundActions}>
        <Button
          size="sm"
          iconStart="check"
          loading={serve.isPending}
          aria-label={t('adminOrder.round_actions.serveLabel', { round: round.number })}
          onClick={() => serve.mutate({ ...target, round: round.number }, { onError: failed })}
        >
          {order.mode === 'takeaway'
            ? t('adminOrder.round_actions.handOver', { round: round.number })
            : t('adminOrder.round_actions.serve', { round: round.number })}
        </Button>
      </span>
    ) : !past && can('orders.take') && roundOpenForStaff(order, round) ? (
      <span className={styles.roundActions}>
        {onChangeItems && round.madeAt === undefined && (
          <Button
            size="sm"
            variant="secondary"
            iconStart="pencil"
            aria-label={t('adminOrder.round_actions.changeLabel', { round: round.number })}
            onClick={() => onChangeItems(order, round.number)}
          >
            {t('adminOrder.round_actions.change')}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          iconStart="xc"
          className={styles.cancelLink}
          aria-label={t('adminOrder.round_actions.cancelLabel', { round: round.number })}
          onClick={() => {
            setRoundToCancel(round.number);
            setView('cancelRound');
          }}
        >
          {t('adminOrder.round_actions.cancel')}
        </Button>
      </span>
    ) : null;
  let body = <OrderSummary order={order} roundActions={roundActions} />;
  let footer;

  // A takeaway that's ready and still to pay: the customer is at the counter, so collecting can
  // hand it over too (only once the payment is taken).
  const handsOver =
    order.mode === 'takeaway' && order.status === 'ready' && due > 0 && can('service.respond');
  const collecting = collect.isPending || serve.isPending;
  /** Awaited, not mutate's callbacks: the lists may drop the order before the answer is handled. */
  const takePayment = async (handOver: boolean) => {
    if (!choice.ready || collecting) return;
    let paid: Order;
    try {
      paid = await collect.mutateAsync({ ...target, body: { ...choice.body, entryId } });
    } catch (error) {
      collectFailed(error);
      return;
    }
    let handed = false;
    if (handOver) {
      try {
        await serve.mutateAsync(target);
        handed = true;
      } catch {
        // Paid all the same: only the hand-over is left to do.
        showToast(t('adminOrder.collect.notHandedOver', { order: order.id }), { tone: 'error' });
        onClose();
        return;
      }
    }
    showToast(
      t(handed ? 'adminOrder.collect.doneHandedOver' : 'adminOrder.collect.done', {
        order: order.id,
      }),
      { tone: 'success', ...receipt([paid]) },
    );
    onClose();
  };

  if (view === 'collect') {
    title = t('adminOrder.collect.title');
    description = t('adminOrder.collect.subtitle', { order: order.id, amount: money.format(due) });
    body = (
      <CollectScreen
        orders={[order]}
        choice={choice}
        // The QR's button says Collect and no more: handing over stays a tap of its own.
        onCollect={() => void takePayment(false)}
      />
    );
    const amount = money.format(choice.toCollect);
    footer = (
      <div className={styles.actions}>
        <Button
          block
          className={styles.wraps}
          iconStart="check"
          loading={collecting}
          disabled={!choice.ready}
          onClick={() => void takePayment(handsOver)}
        >
          {t(handsOver ? 'adminOrder.collect.andHandOver' : 'adminOrder.collect.confirm', {
            amount,
          })}
        </Button>
        {handsOver && (
          <Button
            block
            variant="secondary"
            disabled={!choice.ready || collecting}
            onClick={() => void takePayment(false)}
          >
            {t('adminOrder.collect.only')}
          </Button>
        )}
      </div>
    );
  } else if (view === 'editDetails') {
    title = t('adminOrder.details.title', { order: order.id });
    description = undefined;
    body = <EditOrderDetails order={order} onDone={() => setView('details')} />;
    footer = undefined;
  } else if (view === 'cancel') {
    title = t('adminOrder.cancel.title', { order: order.id });
    description = undefined;
    body = <CancelOrderView refund={paidAmount(order)} value={reason} onChange={setReason} />;
    footer = (
      <Button
        block
        className={styles.danger}
        loading={cancel.isPending}
        onClick={() =>
          cancel.mutate(
            { ...target, body: { reason } },
            {
              onSuccess: () => {
                showToast(t('adminOrder.cancel.done', { order: order.id }));
                onClose();
              },
              onError: failed,
            },
          )
        }
      >
        {t('adminOrder.cancel.confirm')}
      </Button>
    );
  } else if (view === 'cancelRound' && roundToCancel !== null) {
    const round = order.rounds?.find((r) => r.number === roundToCancel);
    title = t('adminOrder.cancelRound.title', { round: roundToCancel });
    description = t('adminOrder.cancelRound.body');
    body = (
      <ul className={styles.cancelItems}>
        {(round?.items ?? [])
          .filter((item) => item.quantity > 0)
          .map((item, index) => (
            <li key={`${item.dishSlug}-${index}`}>
              <span>
                {item.quantity} × {item.name}
              </span>
              <span>{money.format(item.unitPrice * item.quantity)}</span>
            </li>
          ))}
      </ul>
    );
    footer = (
      <Button
        block
        className={styles.danger}
        loading={cancelRound.isPending}
        onClick={() =>
          cancelRound.mutate(
            { branchId: branch.id, orderId: order.id, round: roundToCancel },
            {
              onSuccess: () => {
                showToast(
                  t('adminOrder.cancelRound.done', { round: roundToCancel, order: order.id }),
                );
                setRoundToCancel(null);
                setView('details');
              },
              onError: failed,
            },
          )
        }
      >
        {t('adminOrder.cancelRound.confirm', { round: roundToCancel })}
      </Button>
    );
  } else {
    // A counter sale can be handed over at any time, once it's paid.
    const ready = order.status === 'ready' || canHandOver(order);
    const paysFirst = handsOver || (order.counter === true && due > 0);
    // What their role here lets them do (the rest isn't offered).
    const take = can('orders.take');
    const dineIn = take && !past && order.mode === 'dineIn' && order.status !== 'cancelled';
    // Still to pay: more goes on this bill. Paid in full: more is a new order, not a reopened bill.
    const canAdd = onAddItems && dineIn && due > 0;
    const canNew = onNewOrder && dineIn && due === 0;
    // A running order's rounds each have their own Change (in their heading).
    const multiRound = (order.rounds ?? []).filter((r) => r.status !== 'cancelled').length > 1;
    const canChange =
      take && !past && !multiRound && onChangeItems && editableRound(order) !== null;
    const live = !past && !finished;
    const canRush = live && take;
    // Cancelling gives back what's paid: without the package's refunds, only an unpaid order
    // (or a bill discounted to nothing: nothing was paid).
    const paidSome = paidAmount(order) > 0;
    // A delivery that only looks delivered because its time passed, unpaid (refused at the door).
    const canCancel =
      (live || order.deliveredByClock === true) &&
      can('orders.cancel') &&
      (!paidSome || hasFeature(branch, 'refunds'));
    // A bill discounted to nothing and never paid: its discounts, each with Take off.
    if (!past && isFreeBill(order)) {
      body = (
        <>
          {body}
          <DiscountPanel orders={[order]} open={false} onOpenChange={() => undefined} />
        </>
      );
    }
    // A phone order's caller's details: changeable until it's picked up or delivered.
    const canEditDetails =
      take && order.byPhone === true && order.status !== 'cancelled' && !finished;
    // Today's station tickets (KOT, BOT…) printed again on this device, marked COPY.
    const canPrint =
      isBackendEnabled() &&
      !past &&
      order.status !== 'cancelled' &&
      (order.rounds?.length ?? 0) > 0 &&
      can('orders.take', 'kitchen.update');
    const canPrintBill = order.status !== 'cancelled';
    footer = (
      <div className={styles.actions}>
        {ready && !severalRounds && can('service.respond') && (
          <Button
            block
            variant={paysFirst && can('payments.collect') ? 'secondary' : 'primary'}
            iconStart="check"
            loading={serve.isPending}
            onClick={() => serve.mutate(target, { onSuccess: onClose, onError: failed })}
          >
            {order.mode === 'takeaway' ? t('adminOrder.handOver') : t('adminOrder.serve')}
          </Button>
        )}
        {due > 0 && can('payments.collect') && (
          <Button
            block
            variant={ready && !severalRounds && !paysFirst ? 'secondary' : 'primary'}
            iconStart="cash"
            meta={money.format(due)}
            onClick={() => setView('collect')}
          >
            {t(handsOver ? 'adminOrder.collectHandOver' : 'adminOrder.collectPayment')}
          </Button>
        )}
        {(canAdd ||
          canNew ||
          canChange ||
          canEditDetails ||
          canRush ||
          canPrint ||
          canPrintBill ||
          canCancel) && (
          <div className={styles.secondary}>
            {canRush && (
              <Button
                size="sm"
                variant={order.rush ? 'primary' : 'secondary'}
                iconStart="flame"
                aria-pressed={order.rush === true}
                loading={rush.isPending}
                onClick={() =>
                  rush.mutate(
                    { ...target, rush: !order.rush },
                    {
                      onSuccess: () =>
                        showToast(
                          t(order.rush ? 'adminOrder.rushOff' : 'adminOrder.rushOn', {
                            order: order.id,
                          }),
                        ),
                      onError: failed,
                    },
                  )
                }
              >
                {order.rush ? t('adminOrder.removeRush') : t('adminOrder.markRush')}
              </Button>
            )}
            {canAdd && (
              <Button
                size="sm"
                variant="secondary"
                iconStart="plus"
                onClick={() => onAddItems(order)}
              >
                {t('adminOrder.addItems')}
              </Button>
            )}
            {canNew && (
              <Button
                size="sm"
                variant="secondary"
                iconStart="plus"
                onClick={() => onNewOrder(order)}
              >
                {t('adminOrder.newOrder')}
              </Button>
            )}
            {canChange && (
              <Button
                size="sm"
                variant="secondary"
                iconStart="pencil"
                onClick={() => onChangeItems(order)}
              >
                {t('adminOrder.changeItems')}
              </Button>
            )}
            {canEditDetails && (
              <Button
                size="sm"
                variant="secondary"
                iconStart="user"
                onClick={() => setView('editDetails')}
              >
                {t('adminOrder.editDetails')}
              </Button>
            )}
            {canPrint && (
              <Button
                size="sm"
                variant="secondary"
                iconStart="printer"
                onClick={() => tickets.print({ kind: 'copy', order })}
              >
                {t('adminOrder.printTickets')}
              </Button>
            )}
            {canPrintBill && (
              <Button
                size="sm"
                variant="secondary"
                iconStart="receipt"
                onClick={() => print.bill([order])}
              >
                {t('adminPayments.due.printBill')}
              </Button>
            )}
            {canCancel && (
              <Button
                size="sm"
                variant="ghost"
                iconStart="xc"
                className={styles.cancelLink}
                onClick={() => setView('cancel')}
              >
                {t('adminOrder.cancelOrder')}
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      className={view === 'collect' ? screen.dialog : undefined}
      title={title}
      description={description}
      footer={
        view === 'details' ? (
          footer
        ) : (
          <div className={styles.stepActions}>
            <Button variant="secondary" iconStart="back" onClick={() => setView('details')}>
              {t('adminOrder.back')}
            </Button>
            {footer}
          </div>
        )
      }
    >
      {body}
      {print.sheet}
    </Dialog>
  );
}
