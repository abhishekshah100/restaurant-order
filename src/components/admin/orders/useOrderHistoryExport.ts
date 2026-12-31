import { useState } from 'react';
import type { HistoryOrder } from '@/api/contracts';
import { api } from '@/api/endpoints';
import { useContent } from '@/api/hooks';
import { useToast } from '@/context/ToastContext';
import { useAdminToken } from '@/hooks/useAdminSession';
import type { DayRange } from '@/lib/dayRange';
import { downloadXlsx, toXlsx } from '@/lib/xlsx';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useHistoryText } from './useHistoryText';

/** Every matching order, a thousand at a time, into one Excel file (oldest first). */
export function useOrderHistoryExport(
  query: Omit<Parameters<typeof api.orderHistory>[2], 'limit' | 'cursor'>,
  days: DayRange,
) {
  const t = useContent('common');
  const { branch, clock, filePrefix } = useAdminWorkspace();
  const token = useAdminToken();
  const { showToast } = useToast();
  const text = usePaymentText();
  const { cancelText, paymentText } = useHistoryText();
  const [exporting, setExporting] = useState(false);
  const exportAll = async () => {
    if (!token) return;
    setExporting(true);
    try {
      const all: HistoryOrder[] = [];
      let cursor: string | undefined;
      do {
        const page = await api.orderHistory(token, branch.id, {
          ...query,
          limit: 1000,
          ...(cursor ? { cursor } : {}),
        });
        all.push(...page.orders);
        cursor = page.next;
      } while (cursor);
      const c = (key: Parameters<typeof t>[0]) => t(key);
      const workbook = toXlsx(
        t('adminOrders.history.title'),
        all.reverse(),
        [
          c('adminOrders.history.columns.time'),
          c('adminOrders.history.columns.order'),
          c('adminOrders.history.columns.where'),
          c('adminOrders.history.columns.guest'),
          c('adminOrders.history.columns.items'),
          c('adminOrders.history.columns.total'),
          c('adminOrders.history.columns.payment'),
          c('adminOrders.history.columns.due'),
          c('adminOrders.history.columns.method'),
          c('adminOrders.history.columns.status'),
          c('adminOrders.history.columns.cancelReason'),
          c('adminOrders.history.columns.takenBy'),
        ],
        (o: HistoryOrder) => [
          clock.dateTime(o.placedAt),
          o.id,
          text.where(o),
          o.customerName,
          o.items,
          o.total,
          o.status === 'cancelled' ? '' : paymentText(o),
          o.due || '',
          text.methodName(o.method),
          t(`orderStatus.${o.status}`),
          o.status === 'cancelled' ? cancelText(o) : '',
          o.takenBy ?? t('adminOrders.history.row.byGuest'),
        ],
      );
      downloadXlsx(
        workbook,
        t('adminOrders.history.exportFile', {
          branch: filePrefix,
          date: days.from === days.to ? days.from : `${days.from}_${days.to}`,
        }),
      );
    } catch {
      showToast(t('adminOrders.history.exportFailed'), { tone: 'error' });
    } finally {
      setExporting(false);
    }
  };
  return { exporting, exportAll };
}
