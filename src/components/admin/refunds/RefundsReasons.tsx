import { useContent } from '@/api/hooks';
import { cx } from '@/lib/cx';
import { reasonTotals } from '@/lib/refundsReport';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { useReasonLabel } from './useReasonLabel';
import styles from './RefundsPage.module.css';

/** Why, with the most money first; a tap shows only that reason in the list. */
export function RefundsReasons({
  reasons,
  chosen,
  onChoose,
}: {
  reasons: ReturnType<typeof reasonTotals>;
  /** The reason the list shows now ('all': every one). */
  chosen: string;
  onChoose: (reason: string) => void;
}) {
  const t = useContent('common');
  const { money } = useAdminWorkspace();
  const reasonLabel = useReasonLabel();
  const largest = Math.max(1, ...reasons.map((r) => r.amount));
  return (
    <section className={styles.card} aria-labelledby="refunds-reasons">
      <div className={styles.cardHead}>
        <h2 id="refunds-reasons" className={styles.cardTitle}>
          {t('adminRefunds.reasons.title')}
        </h2>
        <p className={styles.muted}>{t('adminRefunds.reasons.hint')}</p>
      </div>
      <ul className={styles.reasonList}>
        {reasons.map((r) => {
          const key = `${r.kind}:${r.reason}`;
          return (
            <li key={key}>
              <button
                type="button"
                className={styles.reason}
                aria-pressed={chosen === key}
                onClick={() => onChoose(chosen === key ? 'all' : key)}
              >
                <span className={styles.reasonHead}>
                  <span className={cx(styles.kind, styles[r.kind])}>
                    {t(`adminRefunds.list.${r.kind}`)}
                  </span>
                  <span className={styles.reasonName}>{reasonLabel(r.kind, r.reason)}</span>
                  <span className={styles.reasonCount}>
                    {t('adminRefunds.reasons.count', { count: r.count })}
                  </span>
                  <strong>{money.format(r.amount)}</strong>
                </span>
                <span className={styles.bar} aria-hidden="true">
                  <span
                    className={styles[r.kind]}
                    style={{ width: `${(r.amount / largest) * 100}%` }}
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
