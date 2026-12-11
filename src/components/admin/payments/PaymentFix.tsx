'use client';

import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useFixPayment } from '@/api/mutations';
import { Button } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { useNow } from '@/hooks/useNow';
import type { AtTableMethodKey } from '@/types/branch';
import type { Order, PaymentTransaction } from '@/types/order';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { usePaymentText } from './usePaymentText';
import styles from './PaymentDialogs.module.css';

/** The person who took a payment may fix it this long after (restaurant-backend › ADR-073). */
const OWN_FIX_MINUTES = 15;

/** A payment staff took in person (not online, a refund, a booking's advance or nothing). */
export const isFixable = (entry: PaymentTransaction) =>
  entry.kind === 'payment' &&
  entry.channel === 'inPerson' &&
  entry.method !== 'deposit' &&
  entry.amount + (entry.tip ?? 0) > 0 &&
  /-T\d+$/.test(entry.id);

/**
 * "Fix how it was paid" on a payment in the order's list (audit Phase 3c): card tapped for
 * cash. The right way in one tap; only the way changes, never the amount, and the cash drawer
 * follows. Shown to managers (cash.review), and to the rest for 15 minutes: the server decides
 * whose it is.
 */
export function PaymentFix({ order, entry }: { order: Order; entry: PaymentTransaction }) {
  const t = useContent('common');
  const { branch, region, can } = useAdminWorkspace();
  const { methodName } = usePaymentText();
  const { showToast } = useToast();
  const fix = useFixPayment();
  const now = useNow();
  const [open, setOpen] = useState(false);
  const recent =
    now !== null && now.getTime() - new Date(entry.at).getTime() <= OWN_FIX_MINUTES * 60_000;
  if (!isFixable(entry) || !can('payments.collect') || !(can('cash.review') || recent)) {
    return null;
  }
  const seq = Number(entry.id.slice(entry.id.lastIndexOf('-T') + 2));

  const save = (method: AtTableMethodKey) =>
    fix.mutate(
      { branchId: branch.id, orderId: order.id, seq, body: { method } },
      {
        onSuccess: () => {
          showToast(t('adminPayments.fix.done', { method: methodName(method) }), {
            tone: 'success',
          });
          setOpen(false);
        },
        onError: (error) =>
          showToast(
            isApiError(error, 'payment_fix_late')
              ? t('adminPayments.fix.late')
              : isApiError(error, 'payment_drawer_closed')
                ? t('adminPayments.fix.drawerClosed')
                : isApiError(error, 'register_closed')
                  ? t('adminCash.errors.closed')
                  : failedMessage(t, error, t('adminPayments.fix.failed')),
            { tone: 'error' },
          ),
      },
    );

  if (!open) {
    return (
      <button type="button" className={styles.fixLink} onClick={() => setOpen(true)}>
        {t('adminPayments.fix.action')}
      </button>
    );
  }
  return (
    <div role="group" aria-label={t('adminPayments.fix.title')} className={styles.fixGroup}>
      <span className={styles.historyMeta}>{t('adminPayments.fix.hint')}</span>
      <div className={styles.fixChoices}>
        {region.payments.atTable.map((method) => {
          const current = method === entry.method;
          return (
            <Button
              key={method}
              size="sm"
              variant={current ? 'primary' : 'secondary'}
              aria-pressed={current}
              loading={fix.isPending && fix.variables?.body.method === method}
              disabled={fix.isPending && fix.variables?.body.method !== method}
              onClick={() => (current ? setOpen(false) : save(method))}
            >
              {methodName(method)}
            </Button>
          );
        })}
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          {t('adminPayments.fix.cancel')}
        </Button>
      </div>
    </div>
  );
}
