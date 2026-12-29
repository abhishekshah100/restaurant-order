'use client';

import { useState } from 'react';
import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useSettleDeposit } from '@/api/mutations';
import { Banner, Button } from '@/components/ui';
import { useToast } from '@/context/ToastContext';
import { DOUBLE_TAP_MS } from '@/lib/constants';
import type { Reservation } from '@/types/admin';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './ReservationExtras.module.css';

/** What a seated party's held deposit has left after their bills used some (none: 0). */
export function depositLeft(booking: Reservation): number {
  const { deposit } = booking;
  if (booking.status !== 'seated' || deposit?.status !== 'held') return 0;
  return Math.max(0, Math.round((deposit.amount - (deposit.used ?? 0)) * 100) / 100);
}

/** The second tap of a double tap on "Refund or keep it" isn't the answer. */
const doubleTap = (askedAt: number) => Date.now() - askedAt < DOUBLE_TAP_MS;

/**
 * "R1012 has ₹500 of its deposit left": once the party has paid, what their bills didn't use is
 * refunded to the guest (cash out of the drawer) or kept (POST …/deposit/settle). Before that it
 * waits for their bill: refunded or kept, it can't come off one any more, so it takes asking first
 * (a party that leaves without ordering), and one wrong tap does nothing.
 */
export function DepositLeft({
  booking,
  done,
}: {
  booking: Reservation;
  /** They've paid here, or came another day. Known without: it's used on a bill, or they've left. */
  done: boolean;
}) {
  const t = useContent('common');
  const { branch, money, can } = useAdminWorkspace();
  const { showToast } = useToast();
  const settle = useSettleDeposit();
  /** When staff asked to refund or keep it before their bill. */
  const [askedAt, setAskedAt] = useState<number>();
  const left = depositLeft(booking);
  if (left <= 0) return null;
  const amount = money.format(left);
  const ready = done || Boolean(booking.deposit?.used) || booking.here?.length === 0;
  const asked = !ready && askedAt !== undefined;
  const run = (outcome: 'refunded' | 'kept') => {
    if (asked && doubleTap(askedAt)) return;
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
  };
  return (
    <Banner
      tone="info"
      icon="cash"
      className={styles.depositLeft}
      action={
        can('reservations.manage') ? (
          <span className={styles.depositLeftActions}>
            {ready || asked ? (
              <>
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
                {asked && (
                  <Button
                    size="sm"
                    variant="ghost"
                    autoFocus
                    disabled={settle.isPending}
                    onClick={() => setAskedAt(undefined)}
                  >
                    {t('adminReservations.deposit.notYet')}
                  </Button>
                )}
              </>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => setAskedAt(Date.now())}>
                {t('adminReservations.deposit.settleEarly')}
              </Button>
            )}
          </span>
        ) : undefined
      }
    >
      <strong>{t('adminReservations.deposit.left', { id: booking.id, amount })}</strong>{' '}
      {t(
        ready
          ? 'adminReservations.deposit.leftHint'
          : asked
            ? 'adminReservations.deposit.earlyHint'
            : 'adminReservations.deposit.waitHint',
      )}
    </Banner>
  );
}
