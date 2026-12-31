import { useContent } from '@/api/hooks';
import { DateInput } from '@/components/admin/DateInput';
import { Icon, Input } from '@/components/ui';
import { parseQuantity } from '@/lib/inventory';
import { RETURN_REASONS } from '@/lib/purchasingFlow';
import { InfoTip } from '../inventory/InfoTip';
import { PriceNote } from './PriceNote';
import type { Line, LineProblem } from './receiveLines';
import { usePurchasingText } from './usePurchasingText';
import styles from './Purchasing.module.css';

/**
 * What was different about an item, or what one bought without an order needs said: how many came,
 * how many were refused and why, the price on the bill, its last good day.
 */
export function ReceiveLineDetails({
  line: l,
  problem,
  expires,
  prices,
  priceAlert,
  onChange,
}: {
  line: Line;
  problem: LineProblem | null;
  expires: string | undefined;
  prices: boolean;
  priceAlert: number | undefined;
  onChange: (change: Partial<Line>) => void;
}) {
  const t = useContent('common');
  const text = usePurchasingText();
  const id = `grn-${l.key}`;
  const rejected = parseQuantity(l.rejected) ?? 0;
  // More than the order still brings: said, not refused (a supplier may send extra).
  const more =
    l.orderLineId && l.check === 'different' && l.expected !== undefined && l.pack
      ? (parseQuantity(l.quantity) ?? 0) > l.expected + 1e-9
      : false;
  return (
    <div className={styles.different}>
      <div className={styles.extraRow}>
        {/* A ticked line came as ordered (cameOf): only its expiry is asked. */}
        {((l.orderLineId && l.check !== 'ok') || l.name === undefined) && (
          <Input
            id={`${id}-q`}
            label={t('adminPurchasing.receive.came')}
            inputMode="decimal"
            value={l.quantity}
            error={problem === 'quantity' ? t('adminInventory.entry.quantityError') : undefined}
            onChange={(e) => onChange({ quantity: e.target.value })}
          />
        )}
        <Input
          id={`${id}-r`}
          label={t('adminPurchasing.receive.rejected')}
          optional
          inputMode="decimal"
          value={l.rejected}
          error={problem === 'rejected' ? t('adminPurchasing.receive.rejectedError') : undefined}
          onChange={(e) => onChange({ rejected: e.target.value })}
        />
        {more && l.pack && (
          <p className={styles.overNote} role="status">
            <Icon name="alert" size="xs" />
            {t('adminPurchasing.receive.more', {
              packs: text.packs(l.expected ?? 0, l.pack),
            })}
          </p>
        )}
        {prices && (
          <Input
            id={`${id}-p`}
            label={t('adminPurchasing.receive.billPrice')}
            optional
            inputMode="decimal"
            placeholder={l.expectedPrice !== undefined ? String(l.expectedPrice) : undefined}
            value={l.price}
            error={problem === 'price' ? t('adminInventory.entry.costError') : undefined}
            onChange={(e) => onChange({ price: e.target.value })}
          />
        )}
      </div>
      {prices && <PriceNote typed={l.price} expected={l.expectedPrice} alert={priceAlert} />}
      {rejected > 0 && (
        <div
          className={styles.reasons}
          role="group"
          aria-label={t('adminPurchasing.receive.rejectReason')}
        >
          <span className={styles.reasonsLabel}>
            {t('adminPurchasing.receive.rejectReason')}
            <InfoTip label={t('adminInventory.tips.label')}>
              {t('adminPurchasing.tips.refused')}
            </InfoTip>
          </span>
          {RETURN_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              className={styles.dayChip}
              aria-pressed={l.reason === r}
              onClick={() => onChange({ reason: l.reason === r ? '' : r })}
            >
              {t(`adminPurchasing.returns.reasons.${r}`)}
            </button>
          ))}
        </div>
      )}
      {expires !== undefined && (
        <div className={styles.extraRow}>
          <DateInput
            id={`${id}-x`}
            label={t('adminInventory.expiry.expires')}
            value={expires}
            error={problem === 'expires' ? t('adminInventory.expiry.dateError') : undefined}
            onChange={(e) => onChange({ expires: e.target.value })}
          />
          <Input
            id={`${id}-lot`}
            label={t('adminInventory.expiry.lot')}
            optional
            maxLength={40}
            autoComplete="off"
            value={l.lot ?? ''}
            onChange={(e) => onChange({ lot: e.target.value })}
          />
        </div>
      )}
    </div>
  );
}
