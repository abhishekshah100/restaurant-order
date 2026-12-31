import { useContent } from '@/api/hooks';
import { Icon } from '@/components/ui';
import { todayWork } from '@/lib/purchasingToday';
import { AcceptPriceButton } from './AcceptPriceButton';
import { TodayCard } from './TodayCard';
import { usePurchasingText } from './usePurchasingText';
import styles from './Purchasing.module.css';

/** Delivered prices to check: a raised one is accepted here, in one tap. */
export function PricesToCheckCard({
  prices,
  onOpenReceipt,
}: {
  prices: ReturnType<typeof todayWork>['pricesToCheck'];
  onOpenReceipt: (receiptId: string) => void;
}) {
  const t = useContent('common');
  const text = usePurchasingText();
  return (
    <TodayCard
      icon="tag"
      tone="warn"
      title={t('adminPurchasing.today.prices.title')}
      tip={t('adminPurchasing.tips.prices')}
      count={prices.length}
      hint={t('adminPurchasing.today.prices.hint')}
    >
      <ul className={styles.rows}>
        {prices.slice(0, 5).map((p) => (
          <li key={p.lineId} className={styles.row}>
            <button
              type="button"
              className={styles.rowMain}
              onClick={() => onOpenReceipt(p.receiptId)}
            >
              <span className={styles.rowTitle}>{p.name}</span>
              <span className={styles.rowMeta}>
                {[
                  p.supplier,
                  p.pricePending
                    ? t('adminPurchasing.receipts.toConfirm')
                    : p.expectedPrice !== undefined &&
                      t('adminPurchasing.today.prices.was', {
                        price: text.perPack(p.price, p.pack),
                        expected: text.money(p.expectedPrice),
                      }),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </button>
            {p.flagged ? (
              <AcceptPriceButton
                receiptId={p.receiptId}
                lineId={p.lineId}
                name={p.name}
                price={p.price}
              />
            ) : (
              <Icon name="chev" size="sm" className={styles.rowChev} />
            )}
          </li>
        ))}
      </ul>
    </TodayCard>
  );
}
