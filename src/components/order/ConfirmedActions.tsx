'use client';

import { useContent, useRegion } from '@/api/hooks';
import { Button } from '@/components/ui';
import { useTableVisit } from '@/components/service/useTableVisit';
import { useServiceRequest } from '@/context/ServiceRequestContext';
import { useRegionCopy } from '@/hooks/useRegionCopy';
import { cx } from '@/lib/cx';
import { orderPath } from '@/lib/orders';
import { billFor, PAY_BILL_PATH } from '@/lib/service';
import type { Order } from '@/types/order';
import styles from './OrderConfirmed.module.css';

/**
 * What a guest can do next from "Order placed" (audit Phase 3b): at a table, Call waiter (with
 * waiter requests in the package) and Pay my bill (the guest's own unpaid orders, where the
 * branch takes payment online for the bill: straight to the pay page); then Track order (with
 * tracking on) and Order something else. `block`: the phone's bar at the bottom.
 */
export function ConfirmedActions({
  order,
  tracking,
  block = false,
}: {
  order: Order;
  tracking: boolean;
  block?: boolean;
}) {
  const t = useContent('orders');
  const { money } = useRegion();
  const { available, openRequest } = useServiceRequest();
  const { onlineMethods } = useRegionCopy();
  const { orders, sessionId, hydrated } = useTableVisit();
  const dineIn = order.mode === 'dineIn';
  // At a table, all at once when the bill is read: a Pay button turning up later would push the
  // others down as the guest taps.
  if (dineIn && !hydrated) return null;
  const owed = dineIn ? billFor(orders, 'mine', sessionId).payableTotal : 0;
  const canPay = owed > 0 && onlineMethods !== '';
  const canCall = dineIn && available;

  return (
    <>
      {(canCall || canPay) && (
        <div className={cx(styles.row, block && styles.rowBlock)}>
          {canCall && (
            <Button
              variant="secondary"
              block={block}
              iconStart="bell"
              onClick={() => openRequest('waiter')}
            >
              {t('actions.callWaiter')}
            </Button>
          )}
          {canPay && (
            <Button href={PAY_BILL_PATH} block={block} iconStart="lock">
              {t('confirmed.payBill', { amount: money.format(owed) })}
            </Button>
          )}
        </div>
      )}
      {tracking && (
        <Button
          href={orderPath(order.id, 'track')}
          block={block}
          iconEnd="arrow"
          variant={canPay ? 'secondary' : 'primary'}
        >
          {t('confirmed.trackOrder')}
        </Button>
      )}
      <Button href="/menu/" block={block} variant="secondary">
        {t('confirmed.orderMore')}
      </Button>
    </>
  );
}
