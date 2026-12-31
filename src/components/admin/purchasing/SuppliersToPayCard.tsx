import { useContent } from '@/api/hooks';
import { Button } from '@/components/ui';
import { cx } from '@/lib/cx';
import { suppliersToPay } from '@/lib/supplierPayments';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { TodayCard } from './TodayCard';
import { usePurchasingText } from './usePurchasingText';
import styles from './Purchasing.module.css';

/** Suppliers to pay: late, or within a week. */
export function SuppliersToPayCard({
  suppliers: toPay,
  today,
  onPay,
}: {
  suppliers: ReturnType<typeof suppliersToPay>;
  today: string;
  onPay: (supplierId: string) => void;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const text = usePurchasingText();
  return (
    <TodayCard
      icon="cash"
      tone={toPay.some((s) => s.overdue > 0) ? 'err' : 'info'}
      title={t('adminPurchasing.today.pay.title')}
      count={toPay.length}
      hint={t('adminPurchasing.today.pay.hint')}
    >
      <ul className={styles.rows}>
        {toPay.map((s) => (
          <li key={s.id} className={cx(styles.row, s.overdue > 0 && styles.rowLate)}>
            <span className={styles.rowMain}>
              <span className={styles.rowTitle}>{s.name}</span>
              <span className={styles.rowMeta}>
                {s.overdue > 0
                  ? t('adminPurchasing.today.pay.late', { amount: text.money(s.overdue) })
                  : t('adminPurchasing.today.pay.soon', {
                      amount: text.money(s.dueSoon),
                      date: clock.day(s.nextDue ?? today),
                    })}
              </span>
            </span>
            <Button size="sm" variant="secondary" onClick={() => onPay(s.id)}>
              {t('adminPurchasing.today.pay.open')}
            </Button>
          </li>
        ))}
      </ul>
    </TodayCard>
  );
}
