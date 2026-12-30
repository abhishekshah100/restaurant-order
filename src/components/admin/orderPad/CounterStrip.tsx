'use client';

import { useEffect, useRef } from 'react';
import { useContent } from '@/api/hooks';
import { Button, Icon } from '@/components/ui';
import { dueOn } from '@/lib/adminOrders';
import { takenFor, type CounterResult } from '@/lib/counterSale';
import { cx } from '@/lib/cx';
import { isFinished } from '@/lib/orders';
import { usePaymentText } from '../payments/usePaymentText';
import { useReceiptAfterCollect } from '../shell/ReceiptPrints';
import styles from './CounterSale.module.css';

/**
 * The counter sale just made, on the pad's header while the next customer is served: the token to
 * give, what was paid, the change to give back and Print receipt. It stays until the next sale is
 * saved. Always there (empty before the first), so a screen reader hears what it says.
 */
export function CounterStrip({ result }: { result: CounterResult | null }) {
  const t = useContent('common');
  const { amount: format } = usePaymentText();
  const receipt = useReceiptAfterCollect();
  const ref = useRef<HTMLDivElement>(null);

  // The button that was tapped has nothing to take any more: the keyboard carries on from here.
  useEffect(() => {
    if (result) ref.current?.focus({ preventScroll: true });
  }, [result]);

  let content = null;
  if (result?.kind === 'already') {
    const { order, token, taken } = result;
    content = (
      <>
        <Icon name="alert" size="sm" />
        <p>
          {token !== undefined && <strong>{t('adminOrder.token', { token })} · </strong>}
          {taken > 0
            ? t('adminOrderPad.counter.already', { order, amount: format(taken) })
            : t('adminOrderPad.counter.alreadyUnpaid', { order })}
        </p>
      </>
    );
  } else if (result) {
    const { order, change } = result;
    const unpaid = dueOn(order) > 0;
    const { onAction, actionLabel } = receipt([order]);
    content = (
      <>
        <Icon name="checkc" size="sm" />
        <p>
          {/* Handed over with it: there's no token to call. */}
          {order.token !== undefined && !isFinished(order) && (
            <strong>{t('adminOrder.token', { token: order.token })} · </strong>
          )}
          {unpaid
            ? t('adminOrderPad.sentNew', { order: order.id })
            : order.total > 0
              ? t('adminOrderPad.counter.paid', { amount: format(takenFor(order)) })
              : t('adminOrderPad.counter.nothing')}
          {change > 0 && (
            <strong> · {t('adminOrderPad.counter.change', { amount: format(change) })}</strong>
          )}
        </p>
        {!unpaid && (
          <Button size="sm" variant="secondary" iconStart="printer" onClick={onAction}>
            {actionLabel}
          </Button>
        )}
      </>
    );
  }

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="status"
      className={cx(content && styles.strip, result?.kind === 'already' && styles.warn)}
    >
      {content}
    </div>
  );
}
