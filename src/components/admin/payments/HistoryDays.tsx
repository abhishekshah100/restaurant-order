import { useContent } from '@/api/hooks';
import { groupByDay } from '@/lib/dayRange';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { LedgerRow } from './LedgerRow';
import { moneyLines } from './historyLines';
import { usePaymentText } from './usePaymentText';
import own from './PaymentHistory.module.css';
import styles from './PaymentsBoard.module.css';

/** Payments and refunds under their day, newest first, each day with its count and total. */
export function HistoryDays({
  lines,
  cashHidden,
  onOpenOrder,
}: {
  lines: ReturnType<typeof moneyLines>;
  /** Counting the drawer blind: no day totals. */
  cashHidden: boolean;
  onOpenOrder: (orderId: string) => void;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const text = usePaymentText();
  const dayLabel = (key: string) => clock.day(key);
  return groupByDay(lines, (l) => clock.dayKey(l.at)).map(({ day, items }) => {
    const net = items.reduce((sum, l) => sum + (l.kind === 'refund' ? -l.amount : l.amount), 0);
    const count = t.plural(
      'adminPayments.history.payments',
      items.filter((l) => l.kind === 'payment').length,
    );
    return (
      <section key={day} className={own.day} aria-label={dayLabel(day)}>
        <h3 className={own.dayHead}>
          <span>{dayLabel(day)}</span>
          <span className={own.dayTotal}>
            {cashHidden
              ? count
              : t('adminPayments.history.dayLine', {
                  count,
                  amount: text.amount(net),
                })}
          </span>
        </h3>
        <ul className={styles.ledger}>
          {items.map((line) => (
            <LedgerRow
              key={line.id}
              entry={line}
              onOpen={line.bookingAdvance ? undefined : () => onOpenOrder(line.order.id)}
            />
          ))}
        </ul>
      </section>
    );
  });
}
