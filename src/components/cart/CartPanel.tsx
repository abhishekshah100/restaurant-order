'use client';

import { Button } from '@/components/ui';
import { useCart } from '@/hooks/useCart';
import { useOrderBill } from '@/hooks/useFulfilment';
import { useCartDiscounts, useCartRows } from '@/hooks/useOffers';
import { useOpenTab } from '@/hooks/useRunningOrder';
import { useVisitLabel } from '@/hooks/useVisitLabel';
import { cx } from '@/lib/cx';
import { useContent } from '@/api/hooks';
import { CartLineItem } from './CartLineItem';
import { PriceSummary } from './PriceSummary';
import styles from './CartPanel.module.css';

export interface CartPanelProps {
  /** Rendered inside the tablet slide-over dialog. */
  inDialog?: boolean;
  onNavigate?: () => void;
}

/** "Your order" column on desktop menu pages (w02) and the tablet slide-over. */
export function CartPanel({ inDialog, onNavigate }: CartPanelProps) {
  const { count, hydrated, editing } = useCart();
  const rows = useCartRows();
  const discounts = useCartDiscounts().rows;
  const tab = useOpenTab();
  const { bill } = useOrderBill();
  const visit = useVisitLabel();
  const t = useContent('cart');
  const Heading = inDialog ? 'p' : 'h2';

  return (
    <aside className={cx(styles.panel, inDialog && styles.inDialog)} aria-label={t('meta.title')}>
      <div className={inDialog ? undefined : styles.sticky}>
        <div className={styles.head}>
          <Heading className="t-h2">{t('panel.title')}</Heading>
          <span className="t-small c2">
            {hydrated && count > 0
              ? t('panel.visitWithCount', { visit, items: t.plural('itemCount', count) })
              : visit}
          </span>
        </div>
        {hydrated && count > 0 ? (
          <>
            <div className={styles.body}>
              <ul>
                {rows.map((row, i) => (
                  <CartLineItem
                    key={row.line.key}
                    row={row}
                    discounts={discounts[i]}
                    variant="panel"
                  />
                ))}
              </ul>
            </div>
            <div className={styles.foot}>
              <PriceSummary bill={bill} variant="combined" />
              <Button href="/cart/" block iconEnd="arrow" onClick={onNavigate}>
                {editing
                  ? t('panel.reviewChanges')
                  : tab
                    ? t('panel.reviewRound')
                    : t('panel.review')}
              </Button>
            </div>
          </>
        ) : (
          <p className={cx('t-small c3', styles.empty)}>{t('empty.title')}</p>
        )}
      </div>
    </aside>
  );
}
