import { isBackendEnabled } from '@/api/backend';
import { useContent } from '@/api/hooks';
import { Button } from '@/components/ui';
import { canHandOver, dueOn, editableRound } from '@/lib/adminOrders';
import { hasFeature } from '@/lib/adminPlan';
import { paidAmount } from '@/lib/lifecycle';
import { isFinished } from '@/lib/orders';
import type { Order } from '@/types/order';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useTicketPrints } from '../shell/TicketPrints';
import type { OrderDetailDialogProps, OrderDialogView } from './OrderDetailDialog';
import styles from './OrderDetailDialog.module.css';

/**
 * The buttons under an order: serve or hand over, collect, and the rest that fits it now (rush,
 * add a round or a new order, change, edit details, print, cancel). What the role here doesn't
 * allow isn't offered.
 */
export function OrderActions({
  order,
  past,
  severalRounds,
  handsOver,
  serving,
  onServe,
  rushing,
  onRush,
  onAddItems,
  onNewOrder,
  onChangeItems,
  onPrintBill,
  onView,
}: Pick<OrderDetailDialogProps, 'onAddItems' | 'onNewOrder' | 'onChangeItems'> & {
  order: Order;
  /** From an earlier day: only settled. */
  past: boolean;
  severalRounds: boolean;
  /** Collecting hands it over too (a takeaway that's ready). */
  handsOver: boolean;
  serving: boolean;
  onServe: () => void;
  rushing: boolean;
  onRush: () => void;
  onPrintBill: () => void;
  /** Opens a step of the dialog. */
  onView: (view: OrderDialogView) => void;
}) {
  const t = useContent('common');
  const { branch, money, can } = useAdminWorkspace();
  const tickets = useTicketPrints();
  const due = dueOn(order);
  const finished = isFinished(order);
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
  const canChange = take && !past && !multiRound && onChangeItems && editableRound(order) !== null;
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
  return (
    <div className={styles.actions}>
      {ready && !severalRounds && can('service.respond') && (
        <Button
          block
          variant={paysFirst && can('payments.collect') ? 'secondary' : 'primary'}
          iconStart="check"
          loading={serving}
          onClick={onServe}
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
          onClick={() => onView('collect')}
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
              loading={rushing}
              onClick={onRush}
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
              onClick={() => onView('editDetails')}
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
            <Button size="sm" variant="secondary" iconStart="receipt" onClick={onPrintBill}>
              {t('adminPayments.due.printBill')}
            </Button>
          )}
          {canCancel && (
            <Button
              size="sm"
              variant="ghost"
              iconStart="xc"
              className={styles.cancelLink}
              onClick={() => onView('cancel')}
            >
              {t('adminOrder.cancelOrder')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
