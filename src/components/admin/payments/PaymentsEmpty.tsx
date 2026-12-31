import { Icon } from '@/components/ui';
import styles from './PaymentsBoard.module.css';

/** Nothing to show in a view of Payments, and why. */
export function PaymentsEmpty({
  icon,
  title,
  body,
}: {
  icon: 'search' | 'checkc' | 'refresh' | 'receipt';
  title: string;
  body: string;
}) {
  return (
    <div className={styles.empty}>
      <span className={styles.emptyIcon} data-icon={icon} aria-hidden="true">
        <Icon name={icon} size="md" />
      </span>
      <p className={styles.emptyTitle}>{title}</p>
      <p className={styles.emptyBody}>{body}</p>
    </div>
  );
}
