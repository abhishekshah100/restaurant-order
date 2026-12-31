import type { HistoryOrder } from '@/api/contracts';
import { useContent } from '@/api/hooks';

/** An order in the history, in words: why it was cancelled, how it was paid. */
export function useHistoryText() {
  const t = useContent('common');
  const cancelText = (o: HistoryOrder) =>
    o.cancelledBy === 'guest'
      ? t('adminOrders.history.row.cancelledByGuest')
      : t('adminOrders.history.row.cancelled', {
          reason: t(`adminOrder.cancel.reasons.${o.cancelReason ?? 'other'}`),
        });
  const paymentText = (o: HistoryOrder) => t(`adminDashboard.paymentStatus.${o.paymentStatus}`);
  return { cancelText, paymentText };
}
