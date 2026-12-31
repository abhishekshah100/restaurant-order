import { useContent } from '@/api/hooks';
import { Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import type { RefundsEntry } from '@/lib/refundsReport';
import { usePaymentText } from '../payments/usePaymentText';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useReasonLabel } from './useReasonLabel';
import styles from './RefundsPage.module.css';

/** One refund or cancellation in the list; a tap opens its order. */
export function RefundRow({
  entry: e,
  isLate,
  onOpen,
}: {
  entry: RefundsEntry;
  isLate: boolean;
  onOpen: () => void;
}) {
  const t = useContent('common');
  const { clock, money } = useAdminWorkspace();
  const { methodName } = usePaymentText();
  const reasonLabel = useReasonLabel();
  return (
    <li className={cx(styles.row, styles.linkRow)}>
      <button
        type="button"
        className={styles.rowButton}
        title={t('adminRefunds.list.open', { order: e.order.id })}
        onClick={onOpen}
      >
        <span className={cx(styles.rowIcon, styles[e.kind])} aria-hidden="true">
          <Icon
            name={e.kind === 'refund' ? 'refresh' : e.part === 'ranOut' ? 'alert' : 'x'}
            size="xs"
          />
        </span>
        <span className={styles.rowMain}>
          <strong>
            {e.kind === 'refund'
              ? t('adminRefunds.list.refundLine', {
                  amount: money.format(e.amount),
                  method: methodName(e.transaction.method),
                })
              : e.part === 'round'
                ? t('adminRefunds.list.roundLine', {
                    round: e.round ?? 0,
                    amount: money.format(e.amount),
                  })
                : e.part === 'ranOut'
                  ? t('adminRefunds.list.ranOutLine', {
                      dishes: e.dishes ?? '',
                      amount: money.format(e.amount),
                    })
                  : t('adminRefunds.list.cancelLine', {
                      amount: money.format(e.amount),
                    })}
          </strong>
          <span className={styles.rowOrder}>
            {t('adminPayments.collect.orderLine', {
              order: e.order.id,
              name: e.order.customerName,
            })}
          </span>
          <span className={styles.muted}>
            {[
              clock.time(e.at),
              e.reason && reasonLabel(e.kind, e.reason),
              e.kind === 'refund'
                ? [e.by && t('adminRefunds.list.by', { name: e.by }), e.transaction.note]
                    .filter(Boolean)
                    .join(' · ')
                : [
                    e.by
                      ? t('adminRefunds.list.by', { name: e.by })
                      : e.who &&
                        t(
                          e.who === 'guest'
                            ? 'adminRefunds.list.byGuest'
                            : 'adminRefunds.list.byRestaurant',
                        ),
                    e.note,
                    e.refundedAuto && t('adminRefunds.list.autoRefund'),
                  ]
                    .filter(Boolean)
                    .join(' · '),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        <span className={styles.rowEnd}>
          {e.kind === 'refund' ? (
            <span
              className={cx(
                styles.chip,
                isLate ? styles.late : e.pending ? styles.onWay : styles.given,
              )}
            >
              {isLate
                ? t('adminRefunds.list.late')
                : e.pending
                  ? t('adminRefunds.list.onWay')
                  : t('adminRefunds.list.given')}
            </span>
          ) : (
            <span
              className={cx(
                styles.chip,
                e.part === 'ranOut' ? styles.ranOutChip : styles.cancelChip,
              )}
            >
              {e.part === 'round'
                ? t('adminRefunds.list.roundChip')
                : e.part === 'ranOut'
                  ? t('adminRefunds.list.ranOutChip')
                  : t('adminRefunds.list.cancel')}
            </span>
          )}
          <Icon name="chev" size="xs" />
        </span>
      </button>
    </li>
  );
}
