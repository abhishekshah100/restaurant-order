import { useContent } from '@/api/hooks';
import { Button } from '@/components/ui';
import { roundOpenForStaff } from '@/lib/adminOrders';
import type { Order, OrderRound } from '@/types/order';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './OrderDetailDialog.module.css';

/**
 * What can be done to one round: served when it's ready (an order of several), or its items
 * changed and the round taken back while the kitchen hasn't made it.
 */
export function RoundActions({
  order,
  round,
  past,
  severalRounds,
  serving,
  onServe,
  onChangeItems,
  onCancel,
}: {
  order: Order;
  round: OrderRound;
  /** From an earlier day: only settled. */
  past: boolean;
  severalRounds: boolean;
  serving: boolean;
  onServe: () => void;
  onChangeItems: ((order: Order, round?: number) => void) | undefined;
  onCancel: () => void;
}) {
  const t = useContent('common');
  const { can } = useAdminWorkspace();
  return severalRounds && round.status === 'ready' && can('service.respond') ? (
    <span className={styles.roundActions}>
      <Button
        size="sm"
        iconStart="check"
        loading={serving}
        aria-label={t('adminOrder.round_actions.serveLabel', { round: round.number })}
        onClick={onServe}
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
        onClick={onCancel}
      >
        {t('adminOrder.round_actions.cancel')}
      </Button>
    </span>
  ) : null;
}
