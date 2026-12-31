import { useContent } from '@/api/hooks';
import { Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import { dayCount } from '@/lib/dayRange';
import { refundsSummary, type RefundsEntry } from '@/lib/refundsReport';
import { useSpanBefore } from '../sales/useSpanBefore';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './RefundsPage.module.css';

/** The three figures at the top: given back (against the days before), cancelled, on the way. */
export function RefundsTiles({
  summary,
  previous,
  pending,
  lateCount,
}: {
  summary: ReturnType<typeof refundsSummary>;
  /** The same number of days just before, to compare. */
  previous: { from: string; to: string; upTo?: string; refunds: number } | undefined;
  /** Online refunds still on their way. */
  pending: RefundsEntry[];
  lateCount: number;
}) {
  const t = useContent('common');
  const { money } = useAdminWorkspace();
  const spanBefore = useSpanBefore();
  const pendingAmount = pending.reduce((sum, e) => sum + e.amount, 0);
  const cancelled = summary.cancelled + summary.cancelledRounds + summary.ranOut;
  return (
    <dl className={styles.tiles}>
      <div className={styles.tile}>
        <dt className={styles.tileLabel}>
          <Icon name="refresh" size="xs" />
          {t('adminRefunds.summary.refunded')}
        </dt>
        <dd className={styles.tileValue}>{money.format(summary.refunded)}</dd>
        <dd className={styles.tileSub}>
          {t('adminRefunds.summary.refundedSub', {
            inPerson: money.format(summary.refundedInPerson),
            online: money.format(summary.refundedOnline),
          })}
        </dd>
        {previous && (
          <dd className={styles.tileCompare}>
            {t('adminRefunds.summary.before', {
              days: spanBefore.previous(dayCount(previous), previous.upTo),
              amount: money.format(previous.refunds),
            })}
          </dd>
        )}
      </div>
      <div className={styles.tile}>
        <dt className={styles.tileLabel}>
          <Icon name="x" size="xs" />
          {t('adminRefunds.summary.cancelled')}
        </dt>
        <dd className={styles.tileValue}>{money.format(summary.cancelledValue)}</dd>
        <dd className={styles.tileSub}>
          {cancelled > 0
            ? (
                [
                  ['orders', summary.cancelled],
                  ['rounds', summary.cancelledRounds],
                  ['ranOut', summary.ranOut],
                ] as const
              )
                .filter(([, count]) => count > 0)
                .map(([part, count]) => t(`adminRefunds.summary.cancelledParts.${part}`, { count }))
                .join(' · ')
            : t('adminRefunds.summary.cancelledNone')}
        </dd>
      </div>
      <div className={cx(styles.tile, pending.length > 0 && styles.tileWarn)}>
        <dt className={styles.tileLabel}>
          <Icon name="clock" size="xs" />
          {t('adminRefunds.summary.pending')}
        </dt>
        <dd className={styles.tileValue}>{pending.length}</dd>
        <dd className={styles.tileSub}>
          {pending.length > 0
            ? t('adminRefunds.summary.pendingSub', {
                amount: money.format(pendingAmount),
              })
            : t('adminRefunds.summary.pendingNone')}
        </dd>
        {lateCount > 0 && (
          <dd className={cx(styles.chip, styles.late)}>
            {t('adminRefunds.summary.pendingLate', { count: lateCount })}
          </dd>
        )}
      </div>
    </dl>
  );
}
