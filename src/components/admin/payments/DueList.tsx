import type { HandBack } from '@/api/contracts';
import { useContent } from '@/api/hooks';
import { Icon } from '@/components/ui';
import { dueOn } from '@/lib/adminOrders';
import { dueSections, type DueGroup } from '@/lib/adminPayments';
import type { Order } from '@/types/order';
import { DueCard } from './DueCard';
import { HandBackRow } from './HandBacks';
import { PaymentsEmpty } from './PaymentsEmpty';
import { tableBills, type CollectKey } from './collectKey';
import { usePaymentText } from './usePaymentText';
import styles from './PaymentsBoard.module.css';

/** To collect: refunds to hand back, bills asked for, today's, then earlier days'. */
export function DueList({
  groups,
  shown,
  handBacks: shownToHand,
  query,
  now,
  onOpenOrder,
  onCollect,
  onHandBack,
  onPrint,
}: {
  /** Every bill still to pay (a table's can be paid together, whatever is searched for). */
  groups: readonly DueGroup[];
  /** The ones the search leaves, in their sections. */
  shown: ReturnType<typeof dueSections>;
  handBacks: readonly HandBack[];
  query: string;
  now: Date | null;
  onOpenOrder: (orderId: string) => void;
  onCollect: (key: CollectKey) => void;
  onHandBack: (handBack: HandBack) => void;
  onPrint: (orders: Order[]) => void;
}) {
  const t = useContent('common');
  const text = usePaymentText();
  const billsAt = (table: number) => tableBills(groups, table);
  const dueRow = (group: DueGroup, earlier = false) => (
    <DueCard
      key={group.key}
      group={group}
      now={now}
      earlier={earlier}
      onOpenOrder={onOpenOrder}
      together={
        group.kind === 'table' && billsAt(group.table).length > 1
          ? {
              count: billsAt(group.table).length,
              due: billsAt(group.table).reduce((sum, o) => sum + dueOn(o), 0),
              onCollect: () => onCollect({ kind: 'table', table: group.table }),
            }
          : undefined
      }
      onPrint={() => onPrint(group.kind === 'table' ? group.orders : [group.order])}
      onCollect={() =>
        onCollect(
          group.kind === 'table' && group.orders.length > 1
            ? { kind: 'table', table: group.table }
            : {
                kind: 'order',
                id: group.kind === 'table' ? group.orders[0]!.id : group.order.id,
              },
        )
      }
    />
  );
  const dueSection = (
    key: 'asked' | 'today' | 'earlier',
    groupsIn: readonly DueGroup[],
    total?: number,
  ) =>
    groupsIn.length > 0 && (
      <section key={key} className={styles.dueSection} aria-labelledby={`due-${key}`}>
        <header className={styles.dueHead} data-tone={key}>
          <h3 id={`due-${key}`} className={styles.dueTitle}>
            {key === 'asked' && <Icon name="bell" size="xs" />}
            {key === 'earlier' && <Icon name="clock" size="xs" />}
            {t(`adminPayments.sections.${key}`)}
            <span className={styles.dueCount}>{groupsIn.length}</span>
          </h3>
          {total !== undefined && <span className={styles.dueTotal}>{text.amount(total)}</span>}
          {key === 'earlier' && (
            <p className={styles.dueHint}>{t('adminPayments.sections.earlierHint')}</p>
          )}
        </header>
        <ul className={styles.dueList}>{groupsIn.map((g) => dueRow(g, key === 'earlier'))}</ul>
      </section>
    );

  const handBackSection = shownToHand.length > 0 && (
    <section key="handBack" className={styles.dueSection} aria-labelledby="due-handBack">
      <header className={styles.dueHead} data-tone="asked">
        <h3 id="due-handBack" className={styles.dueTitle}>
          <Icon name="refresh" size="xs" />
          {t('adminPayments.handBack.section')}
          <span className={styles.dueCount}>{shownToHand.length}</span>
        </h3>
        <span className={styles.dueTotal}>
          {text.amount(shownToHand.reduce((sum, h) => sum + h.amount, 0))}
        </span>
        <p className={styles.dueHint}>{t('adminPayments.handBack.hint')}</p>
      </header>
      <ul className={styles.dueList}>
        {shownToHand.map((h) => (
          <HandBackRow
            key={`${h.order}-${h.seq}`}
            handBack={h}
            onOpenOrder={onOpenOrder}
            onHandBack={() => onHandBack(h)}
          />
        ))}
      </ul>
    </section>
  );

  const hasDue = shown.asked.length + shown.today.length + shown.earlier.length > 0;
  return hasDue || handBackSection ? (
    <div className={styles.dueSections}>
      {handBackSection}
      {dueSection('asked', shown.asked)}
      {dueSection('today', shown.today)}
      {dueSection('earlier', shown.earlier, shown.earlierTotal)}
    </div>
  ) : (
    <PaymentsEmpty
      icon={query.trim() ? 'search' : 'checkc'}
      title={
        query.trim() ? t('adminPayments.empty.searchTitle') : t('adminPayments.empty.collectTitle')
      }
      body={
        query.trim()
          ? t('adminPayments.empty.search', { query: query.trim() })
          : t('adminPayments.empty.collect')
      }
    />
  );
}
