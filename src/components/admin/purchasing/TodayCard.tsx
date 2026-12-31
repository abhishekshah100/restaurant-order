import { useContent } from '@/api/hooks';
import { Icon, type IconName } from '@/components/ui';
import { InfoTip } from '../inventory/InfoTip';
import styles from './Purchasing.module.css';

/** One "needs you" card: its icon and colour, what it is, how many, a line of help, the rows. */
export function TodayCard({
  icon,
  tone,
  title,
  count,
  hint,
  tip,
  children,
}: {
  icon: IconName;
  tone: 'warn' | 'err' | 'info';
  title: string;
  count: number;
  hint: string;
  /** One more sentence, behind an ⓘ. */
  tip?: string;
  children: React.ReactNode;
}) {
  const t = useContent('common');
  return (
    <section className={styles.actionCard} data-tone={tone}>
      <header className={styles.cardHead}>
        <span className={styles.cardIcon} aria-hidden="true">
          <Icon name={icon} size="sm" />
        </span>
        <span className={styles.cardText}>
          <h2 className={styles.cardTitle}>
            {title}
            <span className={styles.cardCount}>{count}</span>
            {tip && <InfoTip label={t('adminInventory.tips.label')}>{tip}</InfoTip>}
          </h2>
          <span className={styles.muted}>{hint}</span>
        </span>
      </header>
      {children}
    </section>
  );
}
