'use client';

import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useSettleDeposit } from '@/api/mutations';
import { Banner, Button } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import type { Reservation } from '@/types/admin';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './ReservationExtras.module.css';

/** What a seated party's held deposit has left after their bills used some (none: 0). */
export function depositLeft(booking: Reservation): number {
  const { deposit } = booking;
  if (booking.status !== 'seated' || deposit?.status !== 'held') return 0;
  return Math.max(0, Math.round((deposit.amount - (deposit.used ?? 0)) * 100) / 100);
}

/**
 * "R1012 has ₹500 of its deposit left": once the party has paid, what their bills didn't use is
 * refunded to the guest (cash out of the drawer) or kept (POST …/deposit/settle).
 */
export function DepositLeft({ booking }: { booking: Reservation }) {
  const t = useContent('common');
  const { branch, money, can } = useAdminWorkspace();
  const { showToast } = useToast();
  const settle = useSettleDeposit();
  const left = depositLeft(booking);
  if (left <= 0) return null;
  const amount = money.format(left);
  const run = (outcome: 'refunded' | 'kept') =>
    settle.mutate(
      { branchId: branch.id, id: booking.id, body: { outcome } },
      {
        onSuccess: () =>
          showToast(
            outcome === 'refunded'
              ? t('adminReservations.deposit.refundedLeft', { amount, id: booking.id })
              : t('adminReservations.deposit.keptLeft', { amount }),
            { tone: 'success' },
          ),
        onError: (error) =>
          showToast(
            isApiError(error, 'register_closed')
              ? t('adminReservations.deposit.registerClosed')
              : failedMessage(t, error, t('adminReservations.deposit.settleFailed')),
            { tone: 'error' },
          ),
      },
    );
  return (
    <Banner
      tone="info"
      icon="cash"
      action={
        can('reservations.manage') ? (
          <span className={styles.depositLeftActions}>
            <Button size="sm" loading={settle.isPending} onClick={() => run('refunded')}>
              {t('adminReservations.deposit.refundLeft', { amount })}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={settle.isPending}
              onClick={() => run('kept')}
            >
              {t('adminReservations.deposit.keepLeft')}
            </Button>
          </span>
        ) : undefined
      }
    >
      <strong>{t('adminReservations.deposit.left', { id: booking.id, amount })}</strong>{' '}
      {t('adminReservations.deposit.leftHint')}
    </Banner>
  );
}
