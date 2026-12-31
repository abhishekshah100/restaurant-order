import { useContent } from '@/api/hooks';
import { groupByDay } from '@/lib/dayRange';
import type { RefundsEntry } from '@/lib/refundsReport';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { RefundRow } from './RefundRow';
import styles from './RefundsPage.module.css';

/** Refunds and cancellations day by day, with what was given back each day. */
export function RefundsByDay({
  entries,
  late,
  onOpenOrder,
}: {
  entries: RefundsEntry[];
  late: (e: RefundsEntry) => boolean;
  onOpenOrder: (orderId: string) => void;
}) {
  const t = useContent('common');
  const { clock, money } = useAdminWorkspace();
  return groupByDay(entries, (e) => clock.dayKey(e.at)).map(({ day, items }) => {
    const givenBack = items.reduce((sum, e) => sum + (e.kind === 'refund' ? e.amount : 0), 0);
    return (
      <section key={day} className={styles.day} aria-label={day}>
        <h3 className={styles.dayHead}>
          <span>{clock.day(day)}</span>
          {givenBack > 0 && (
            <span className={styles.muted}>
              {t('adminRefunds.list.dayTotal', { amount: money.format(givenBack) })}
            </span>
          )}
        </h3>
        <ul className={styles.rows}>
          {items.map((e) => (
            <RefundRow
              key={e.key}
              entry={e}
              isLate={late(e)}
              onOpen={() => onOpenOrder(e.order.id)}
            />
          ))}
        </ul>
      </section>
    );
  });
}
