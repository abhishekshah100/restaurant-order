'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { useContent, useTableDetail } from '@/api/hooks';
import { LoadingSignal } from '@/components/layout/GlobalLoader';
import { Icon } from '@/components/ui';
import { dueOn } from '@/lib/adminOrders';
import { cx } from '@/lib/cx';
import type { BillScope } from '@/types/service';
import { usePaymentPrint } from '../payments/PaymentPrint';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './BillActions.module.css';

// Downloaded the first time a bill is collected from a request.
const TableCollectDialog = dynamic(
  () => import('../tables/TableCollectDialog').then((m) => m.TableCollectDialog),
  { ssr: false, loading: () => <LoadingSignal /> },
);

/**
 * A bill request's own actions, where it's shown (Home, Requests, the table's page): Print bill
 * (the table's open bills, or all its orders once paid) and Collect ₹X (the table's collect
 * form, every order still owing). Once collected, `onPaid` marks the request done (its Done), for
 * staff who may answer requests; for others it stays until someone does.
 * A guest asking for their own orders only, at a table with more than one bill open: none (staff
 * can't tell here which bills are theirs; each order's own Collect on the table's page is).
 * Read from the table's GET …/tables/:table, shared with its page.
 */
export function BillActions({
  table,
  scope,
  onPaid,
  className,
}: {
  table: number;
  scope: BillScope;
  onPaid: () => void;
  className?: string;
}) {
  const t = useContent('common');
  const { branch, money, can } = useAdminWorkspace();
  const detail = useTableDetail(branch.id, table).data;
  const print = usePaymentPrint();
  const [collecting, setCollecting] = useState(false);
  if (!detail) return null;
  const owing = detail.orders.filter((o) => dueOn(o) > 0);
  if (scope === 'mine' && owing.length > 1) return null;
  const toPrint = owing.length > 0 ? owing : detail.orders;
  const amount = money.format(detail.due);

  return (
    <span className={cx(styles.actions, className)}>
      {toPrint.length > 0 && (
        <button
          type="button"
          className={styles.print}
          aria-label={t('adminRequests.bill.printLabel', { table })}
          onClick={() => print.bill(toPrint)}
        >
          <Icon name="receipt" size="xs" />
          {t('adminRequests.bill.print')}
        </button>
      )}
      {detail.due > 0 && can('payments.collect') && (
        <button
          type="button"
          className={styles.collect}
          aria-label={t('adminRequests.bill.collectLabel', { amount, table })}
          onClick={() => setCollecting(true)}
        >
          <Icon name="cash" size="xs" />
          {t('adminRequests.bill.collect', { amount })}
        </button>
      )}
      {collecting && (
        <TableCollectDialog
          detail={detail}
          onPaid={can('service.respond') ? onPaid : () => undefined}
          onClose={() => setCollecting(false)}
        />
      )}
      {print.sheet}
    </span>
  );
}
