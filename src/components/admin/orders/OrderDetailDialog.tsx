'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { isApiError } from '@/api/client';
import { useContent } from '@/api/hooks';
import {
  useCancelByStaff,
  useCancelRound,
  useCollectPayment,
  useMarkServed,
  useSetRush,
} from '@/api/mutations';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Button, Dialog } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { dueOn, isFreeBill, liveRounds } from '@/lib/adminOrders';
import { newEntryId } from '@/lib/inventory';
import { paidAmount } from '@/lib/lifecycle';
import type { CancelReason } from '@/types/admin';
import type { Order, OrderRound } from '@/types/order';
import { useCollectChoice } from '../payments/CollectFields';
import { CollectScreen } from '../payments/CollectScreen';
import { DiscountPanel } from '../payments/DiscountPanel';
import { usePaymentPrint } from '../payments/PaymentPrint';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useReceiptAfterCollect } from '../shell/ReceiptPrints';
import { CancelOrderView } from './OrderActionViews';
import { OrderActions } from './OrderActions';
import { OrderSummary } from './OrderSummary';
import { RoundActions } from './RoundActions';
import screen from '../payments/CollectScreen.module.css';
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
export interface OrderDetailDialogProps {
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
  const roundActions = (round: OrderRound) => (
    <RoundActions
      order={order}
      round={round}
      past={past}
      severalRounds={severalRounds}
      serving={serve.isPending}
      onServe={() => serve.mutate({ ...target, round: round.number }, { onError: failed })}
      onChangeItems={onChangeItems}
      onCancel={() => {
        setRoundToCancel(round.number);
        setView('cancelRound');
      }}
    />
  );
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
    // A bill discounted to nothing and never paid: its discounts, each with Take off.
    if (!past && isFreeBill(order)) {
      body = (
        <>
          {body}
          <DiscountPanel orders={[order]} open={false} onOpenChange={() => undefined} />
        </>
      );
    }
    footer = (
      <OrderActions
        order={order}
        past={past}
        severalRounds={severalRounds}
        handsOver={handsOver}
        serving={serve.isPending}
        onServe={() => serve.mutate(target, { onSuccess: onClose, onError: failed })}
        rushing={rush.isPending}
        onRush={() =>
          rush.mutate(
            { ...target, rush: !order.rush },
            {
              onSuccess: () =>
                showToast(
                  t(order.rush ? 'adminOrder.rushOff' : 'adminOrder.rushOn', { order: order.id }),
                ),
              onError: failed,
            },
          )
        }
        onAddItems={onAddItems}
        onNewOrder={onNewOrder}
        onChangeItems={onChangeItems}
        onPrintBill={() => print.bill([order])}
        onView={setView}
      />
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
