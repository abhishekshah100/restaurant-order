import { useState } from 'react';
import { api } from '@/api/endpoints';
import { useContent } from '@/api/hooks';
import { useToast } from '@/context/ToastContext';
import { useAdminToken } from '@/hooks/useAdminSession';
import { fileDay } from '@/lib/clock';
import type { DayRange } from '@/lib/dayRange';
import { downloadXlsx, toXlsxBook, type Cell } from '@/lib/xlsx';
import type { SupplierPayment } from '@/types/purchasing';
import { useExpenseText } from '../expenses/useExpenseText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

/**
 * Supplier bills and payments in Excel: each supplier as it stands now with what was bought and
 * paid on the days given, then every payment made on them (cancelled ones on a sheet of their own).
 */
export function usePaymentsExcel() {
  const t = useContent('common');
  const token = useAdminToken();
  const { branch, clock, filePrefix } = useAdminWorkspace();
  const { showToast } = useToast();
  const text = useExpenseText();
  const [busy, setBusy] = useState(false);

  const download = async (range: DayRange) => {
    if (busy || !token) return;
    setBusy(true);
    try {
      const [owed, history] = await Promise.all([
        api.payables(token, branch.id, range),
        api.supplierPayments(token, branch.id, range),
      ]);
      const days = { from: fileDay(clock, range.from), to: fileDay(clock, range.to) };
      const at = 'adminPurchasing.payments.report.columns';
      const row = (p: SupplierPayment): Cell[] => [
        fileDay(clock, p.day),
        p.supplier.name,
        p.amount,
        text.method(p.method),
        p.bills.map((b) => `#${b.number}`).join(', '),
        p.reference ?? '',
        p.note ?? '',
        p.added.by ?? '',
      ];
      const columns = [
        t(`${at}.day`),
        t(`${at}.supplier`),
        t(`${at}.amount`),
        t(`${at}.method`),
        t(`${at}.bills`),
        t(`${at}.reference`),
        t(`${at}.note`),
        t(`${at}.by`),
      ];
      // Oldest first, as an account book reads.
      const oldest = [...history.payments].reverse();
      const cancelled = oldest.filter((p) => p.cancelled);
      const sums = owed.total;
      const workbook = toXlsxBook([
        {
          name: t('adminPurchasing.payments.report.sheets.suppliers'),
          columns: [
            t(`${at}.supplier`),
            t(`${at}.owed`),
            t(`${at}.overdue`),
            t(`${at}.credit`),
            t(`${at}.nextDue`),
            t(`${at}.bought`, days),
            t(`${at}.paid`, days),
          ],
          rows: [
            ...owed.suppliers.map((s): Cell[] => [
              s.name,
              s.owed,
              s.overdue,
              s.credit,
              s.nextDue ? fileDay(clock, s.nextDue) : '',
              s.bought,
              s.paid,
            ]),
            [
              t('adminPurchasing.payments.report.total'),
              sums.owed,
              sums.overdue,
              sums.credit,
              '',
              sums.bought,
              sums.paid,
            ],
          ],
        },
        {
          name: t('adminPurchasing.payments.report.sheets.payments'),
          columns,
          rows: oldest.filter((p) => !p.cancelled).map(row),
        },
        ...(cancelled.length > 0
          ? [
              {
                name: t('adminPurchasing.payments.report.sheets.cancelled'),
                columns: [...columns, t(`${at}.reason`)],
                rows: cancelled.map((p) => [...row(p), p.cancelled?.reason ?? '']),
              },
            ]
          : []),
      ]);
      const file = t('adminPurchasing.payments.report.file', { branch: filePrefix, ...range });
      downloadXlsx(workbook, `${file}.xlsx`);
    } catch {
      showToast(t('adminPurchasing.payments.report.excelFailed'), { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return { busy, download };
}
