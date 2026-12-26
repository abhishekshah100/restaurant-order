'use client';

import { useContent } from '@/api/hooks';
import { Button, Dialog, Icon } from '@/components/ui';
import { cx } from '@/lib/cx';
import type { PurchaseOrder } from '@/types/purchasing';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { usePurchasingText } from './usePurchasingText';
import styles from './Purchasing.module.css';

/**
 * Receiving › What arrived?: the orders on the way (late ones first, in red) to pick from, and
 * "Bought without an order" (the market, the milk van). None is only said once they've been read:
 * until then that it's looking, or that it couldn't, with Try again.
 */
export function ReceivePicker({
  onTheWay,
  reading,
  today,
  onPick,
  onRetry,
  onClose,
}: {
  onTheWay: readonly PurchaseOrder[];
  /** Where reading the orders stands. */
  reading: 'loading' | 'failed' | 'done';
  today: string;
  onPick: (source: string | 'direct') => void;
  onRetry: () => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const text = usePurchasingText();
  return (
    <Dialog
      open
      onClose={onClose}
      presentation="adaptive"
      title={t('adminPurchasing.receive.title')}
      description={t('adminPurchasing.receive.whichIntro')}
    >
      <div className={styles.editor}>
        {onTheWay.length > 0 ? (
          <ul className={styles.pickList}>
            {onTheWay.map((o) => {
              const late = o.expectedOn !== undefined && o.expectedOn < today;
              return (
                <li key={o.id}>
                  <button type="button" className={styles.pick} onClick={() => onPick(o.id)}>
                    <span className={styles.pickIcon} aria-hidden="true">
                      <Icon name="bag" size="sm" />
                    </span>
                    <span className={styles.rowMain}>
                      <span className={styles.rowTitle}>{o.supplier.name}</span>
                      <span className={cx(styles.rowMeta, late && styles.lateText)}>
                        {[
                          text.ref('order', o.number),
                          t.plural('adminPurchasing.orders.lineCount', o.lines.length),
                          o.expectedOn &&
                            (late
                              ? t('adminPurchasing.today.lateSince', {
                                  date: clock.day(o.expectedOn),
                                })
                              : t('adminPurchasing.orders.expected', {
                                  date: clock.day(o.expectedOn),
                                })),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                    <Icon name="chev" size="sm" className={styles.rowChev} />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : reading === 'loading' ? (
          <p className={styles.muted} role="status" aria-busy="true">
            {t('adminPurchasing.receive.ordersLoading')}
          </p>
        ) : reading === 'failed' ? (
          <div className={styles.readFailed} role="alert">
            <p className={styles.error}>{t('adminPurchasing.receive.ordersFailed')}</p>
            <Button size="sm" variant="secondary" iconStart="refresh" onClick={onRetry}>
              {t('adminInventory.retry')}
            </Button>
          </div>
        ) : (
          <p className={styles.note}>
            <Icon name="info" size="xs" />
            {t('adminPurchasing.receive.noneOnTheWay')}
          </p>
        )}
        <button
          type="button"
          className={cx(styles.pick, styles.pickDirect)}
          onClick={() => onPick('direct')}
        >
          <span className={styles.pickIcon} aria-hidden="true">
            <Icon name="store" size="sm" />
          </span>
          <span className={styles.rowMain}>
            <span className={styles.rowTitle}>{t('adminPurchasing.receive.direct')}</span>
            <span className={styles.rowMeta}>{t('adminPurchasing.receive.directHint')}</span>
          </span>
          <Icon name="chev" size="sm" className={styles.rowChev} />
        </button>
      </div>
    </Dialog>
  );
}
