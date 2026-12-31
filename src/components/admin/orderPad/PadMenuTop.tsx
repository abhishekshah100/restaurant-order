import { useContent } from '@/api/hooks';
import { Icon } from '@/components/ui';
import type { CartLine } from '@/types/cart';
import styles from './OrderPad.module.css';

/** Above the menu: dishes left out, and "Same again" (the order's last round in a tap). */
export function PadMenuTop({
  leftOut,
  again,
  onAgain,
}: {
  leftOut: string[];
  again: Pick<CartLine, 'quantity'>[] | undefined;
  onAgain: () => void;
}) {
  const t = useContent('common');
  return (
    <>
      {/* Said here too: the order can be sent without opening the review. */}
      {leftOut.length > 0 && (
        <p className={styles.removed} role="status">
          {t('adminOrderPad.againSkipped', { items: leftOut.join(', ') })}
        </p>
      )}
      {again && again.length > 0 && (
        <button type="button" className={styles.again} onClick={onAgain}>
          <Icon name="refresh" size="sm" />
          {t.plural(
            'adminOrderPad.again',
            again.reduce((n, l) => n + l.quantity, 0),
          )}
        </button>
      )}
    </>
  );
}
