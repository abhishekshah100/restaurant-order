import { useContent } from '@/api/hooks';
import { Chip } from '@/components/ui';
import { cx } from '@/lib/cx';
import { MAX_PARTY } from '@/lib/reservations';
import styles from './ReservationEditor.module.css';

/** Sizes shown at first; "9+" brings the rest. */
const COMMON_SIZES = 8;

/** How many guests, in one tap (two for a big party: "9+", then the size). */
export function PartyPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (partySize: number) => void;
}) {
  const t = useContent('common');
  const big = value > COMMON_SIZES;
  const sizes = Array.from({ length: big ? MAX_PARTY : COMMON_SIZES }, (_, i) => i + 1);

  return (
    <div className={styles.field}>
      <span className={styles.label} id="res-party">
        {t('adminReservations.editor.party')}
      </span>
      <div className={cx(styles.times, styles.sizes)} role="group" aria-labelledby="res-party">
        {sizes.map((size) => (
          <Chip
            key={size}
            pressed={value === size}
            aria-label={t.plural('adminReservations.editor.partyValue', size)}
            onClick={() => onChange(size)}
          >
            {size}
          </Chip>
        ))}
        {!big && (
          <Chip
            aria-label={t('adminReservations.editor.partyMoreLabel', { count: COMMON_SIZES + 1 })}
            onClick={() => onChange(COMMON_SIZES + 1)}
          >
            {t('adminReservations.editor.partyMore', { count: COMMON_SIZES + 1 })}
          </Chip>
        )}
      </div>
    </div>
  );
}
