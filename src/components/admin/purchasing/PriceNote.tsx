'use client';

import { useContent } from '@/api/hooks';
import { Icon } from '@/components/ui';
import { parseCost } from '@/lib/inventory';
import { priceRise } from '@/lib/purchasingFlow';
import styles from './Purchasing.module.css';
import { usePurchasingText } from './usePurchasingText';

/**
 * Under a price as it's typed from the bill: how far above the expected one it is, once that's
 * more than the branch's price warning. Whoever buys has then seen it, so it isn't asked about
 * later; from double on it is, and this says to check the number.
 */
export function PriceNote({
  typed,
  expected,
  alert,
}: {
  typed: string;
  expected: number | undefined;
  /** The branch's price warning, in percent; unknown until it's read. */
  alert: number | undefined;
}) {
  const t = useContent('common');
  const text = usePurchasingText();
  const rise = priceRise(parseCost(typed), expected, alert);
  if (!rise) return null;
  return (
    <p className={styles.overNote} role="status">
      <Icon name="alert" size="xs" />
      {t(rise.double ? 'adminPurchasing.receive.priceDouble' : 'adminPurchasing.receive.priceUp', {
        percent: rise.percent,
        expected: text.money(expected ?? 0),
      })}
    </p>
  );
}
