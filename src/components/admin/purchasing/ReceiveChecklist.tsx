import type { ReactNode } from 'react';
import { useContent } from '@/api/hooks';
import { Button, Icon } from '@/components/ui';
import { quantityText } from '@/lib/inventory';
import type { PurchaseOrder } from '@/types/purchasing';
import type { Line } from './receiveLines';
import { usePurchasingText } from './usePurchasingText';
import styles from './Purchasing.module.css';

/** Against an order: its items as a checklist, ticked as ordered. */
export function ReceiveChecklist({
  order,
  lines: shown,
  prices,
  nothingChecked,
  detailsOf,
  onChange,
  onAllCame,
}: {
  order: PurchaseOrder;
  lines: Line[];
  prices: boolean;
  /** Saving was tried with nothing ticked. */
  nothingChecked: boolean;
  /** What's asked about an item: when different, or as ordered with a last good day. */
  detailsOf: (line: Line) => ReactNode;
  onChange: (key: number, change: Partial<Line>) => void;
  onAllCame: () => void;
}) {
  const t = useContent('common');
  const text = usePurchasingText();
  return (
    <section className={styles.editorBlock}>
      <div className={styles.blockHead}>
        <span className={styles.rowMain}>
          <span className={styles.orderSupplierBig}>{order.supplier.name}</span>
          <span className={styles.muted}>{t('adminPurchasing.receive.checkIntro')}</span>
        </span>
      </div>
      <Button
        variant={shown.every((l) => l.check === 'ok') ? 'secondary' : 'primary'}
        iconStart="checkc"
        onClick={onAllCame}
      >
        {t('adminPurchasing.receive.allCame')}
      </Button>
      {shown.length === 0 && (
        <p className={styles.note}>{t('adminPurchasing.receive.nothingLeft')}</p>
      )}
      <ul className={styles.checklist}>
        {shown.map((l) => (
          <li key={l.key} className={styles.checkItem} data-check={l.check}>
            <div className={styles.checkRow}>
              <button
                type="button"
                className={styles.tick}
                aria-pressed={l.check === 'ok'}
                aria-label={t('adminPurchasing.receive.tick', { item: l.name ?? '' })}
                onClick={() =>
                  onChange(l.key, { check: l.check === 'ok' ? 'open' : 'ok', quantity: '' })
                }
              >
                {l.check === 'ok' && <Icon name="check" size="sm" />}
              </button>
              <span className={styles.rowMain}>
                <span className={styles.rowTitle}>{l.name}</span>
                <span className={styles.rowMeta}>
                  {[
                    l.pack && l.expected !== undefined && text.packs(l.expected, l.pack),
                    prices &&
                      l.expectedPrice !== undefined &&
                      l.pack &&
                      text.perPack(l.expectedPrice, l.pack),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <button
                type="button"
                className={styles.differentToggle}
                aria-pressed={l.check === 'different'}
                onClick={() =>
                  onChange(l.key, {
                    check: l.check === 'different' ? 'open' : 'different',
                    quantity: l.check === 'different' ? '' : quantityText(l.expected ?? 0),
                  })
                }
              >
                {t('adminPurchasing.receive.different')}
              </button>
            </div>
            {l.check !== 'open' && detailsOf(l)}
          </li>
        ))}
      </ul>
      {nothingChecked && (
        <p className={styles.error} role="alert">
          {t('adminPurchasing.receive.nothingChecked')}
        </p>
      )}
    </section>
  );
}
