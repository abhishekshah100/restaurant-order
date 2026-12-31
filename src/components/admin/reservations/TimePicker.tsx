import { useContent } from '@/api/hooks';
import { Chip } from '@/components/ui';
import { cx } from '@/lib/cx';
import { timesByHour } from '@/lib/reservations';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import styles from './ReservationEditor.module.css';

/**
 * When the party comes, as buttons: the day's hours, then the quarter hours of the one picked.
 * An hour picks its first time, so a booking on the hour takes one tap.
 */
export function TimePicker({
  slots,
  value,
  error,
  onChange,
}: {
  /** The times on offer that day (ISO). */
  slots: readonly string[];
  /** The one picked; '' until there is one. */
  value: string;
  error?: string;
  onChange: (at: string) => void;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  const hours = timesByHour(slots, clock);
  const picked = hours.find((hour) => hour.slots.includes(value));

  return (
    <div className={styles.field}>
      <span className={styles.label} id="res-time">
        {t('adminReservations.editor.time')}
      </span>
      {hours.length > 0 && (
        <div className={styles.times} role="group" aria-labelledby="res-time">
          {hours.map((hour) => (
            <Chip key={hour.key} pressed={hour === picked} onClick={() => onChange(hour.slots[0]!)}>
              {hour.label}
            </Chip>
          ))}
        </div>
      )}
      {picked && picked.slots.length > 1 && (
        <div
          className={cx(styles.times, styles.quarters)}
          role="group"
          aria-label={t('adminReservations.editor.timeExact')}
        >
          {picked.slots.map((at) => {
            const time = clock.time(at);
            return (
              <Chip key={at} pressed={at === value} aria-label={time} onClick={() => onChange(at)}>
                {time.split(' ')[0]}
              </Chip>
            );
          })}
        </div>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
