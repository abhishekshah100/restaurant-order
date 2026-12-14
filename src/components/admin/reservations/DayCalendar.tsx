import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useContent } from '@/api/hooks';
import { IconButton } from '@/components/ui';
import { useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { cx } from '@/lib/cx';
import {
  addDays,
  addMonths,
  dayParts,
  monthName,
  monthOf,
  monthsLater,
  monthWeeks,
} from '@/lib/reservations';
import styles from './DayCalendar.module.css';

/** Sunday to Saturday, as the calendar's column heads ("Su"…"Sa" read as "Sunday"…). */
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => {
  const at = new Date(Date.UTC(2023, 0, 1 + i, 12)); // 1 Jan 2023 was a Sunday
  const name = (weekday: 'short' | 'long') =>
    new Intl.DateTimeFormat('en-US', { weekday, timeZone: 'UTC' }).format(at);
  return { short: name('short').slice(0, 2), long: name('long') };
});

const KEY_STEPS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

/**
 * A month of days to pick one from, between `min` and `max` (calendar days, "2026-10-17"). Opens
 * on the picked day's month with focus on it; the arrow keys move a day or a week, Page Up/Down
 * a month, Enter picks, Esc closes (without closing a dialog it's in). `counts` puts a dot on
 * days with bookings. `today` is ringed (default `min`, where the bookings' days start).
 */
export function DayCalendar({
  id,
  className,
  value,
  min,
  max,
  today = min,
  counts,
  onPick,
  onClose,
}: {
  id: string;
  className?: string;
  value: string;
  min: string;
  max: string;
  today?: string;
  counts?: Readonly<Record<string, number>>;
  onPick: (key: string) => void;
  onClose: () => void;
}) {
  const t = useContent('common');
  // Months as the branch counts them: Nepali (Baisakh…) where it shows that calendar.
  const { calendar } = useAdminWorkspace().clock;
  const ref = useRef<HTMLDivElement>(null);
  const clamp = (key: string) => (key < min ? min : key > max ? max : key);
  const [focused, setFocused] = useState(() => clamp(value || today));
  const [month, setMonth] = useState(() => monthOf(focused, calendar));
  // Focus follows the keyboard (and goes to the picked day on open), not a click on the arrows.
  const moveFocus = useRef(true);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    ref.current?.querySelector<HTMLButtonElement>(`[data-day="${focused}"]`)?.focus();
  }, [focused]);

  // Esc closes the calendar only: stopped here, before a dialog's listener on the document.
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };
    root.addEventListener('keydown', onKeyDown);
    return () => root.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const go = (key: string) => {
    const next = clamp(key);
    moveFocus.current = true;
    setFocused(next);
    setMonth(monthOf(next, calendar));
  };

  const onGridKeyDown = (event: KeyboardEvent) => {
    const step = KEY_STEPS[event.key];
    if (step !== undefined) go(addDays(focused, step));
    else if (event.key === 'PageUp') go(monthsLater(focused, -1, calendar));
    else if (event.key === 'PageDown') go(monthsLater(focused, 1, calendar));
    else return;
    event.preventDefault();
  };

  const weeks = monthWeeks(month, calendar);
  const inRange = (key: string) => key >= min && key <= max;
  // One day in the grid takes Tab: the focused one, else the month's first that can be picked.
  const tabStop =
    monthOf(focused, calendar) === month
      ? focused
      : (weeks.flat().find((key): key is string => key !== null && inRange(key)) ?? '');
  const title = `${id}-title`;

  return (
    <div ref={ref} id={id} className={cx(styles.calendar, className)}>
      <div className={styles.head}>
        <IconButton
          icon="chev"
          className={styles.previous}
          size="sm"
          label={t('adminReservations.days.previousMonth')}
          disabled={month <= monthOf(min, calendar)}
          onClick={() => setMonth(addMonths(month, -1, calendar))}
        />
        <h4 id={title} className={styles.month} aria-live="polite">
          {monthName(month, calendar)}
        </h4>
        <IconButton
          icon="chev"
          size="sm"
          label={t('adminReservations.days.nextMonth')}
          disabled={month >= monthOf(max, calendar)}
          onClick={() => setMonth(addMonths(month, 1, calendar))}
        />
      </div>
      <table className={styles.grid} role="grid" aria-labelledby={title} onKeyDown={onGridKeyDown}>
        <thead>
          <tr>
            {WEEKDAYS.map((d) => (
              <th key={d.long} scope="col" abbr={d.long}>
                {d.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={w}>
              {week.map((key, i) => {
                if (!key) return <td key={i} />;
                const parts = dayParts(key, calendar);
                const count = counts?.[key] ?? 0;
                const label = `${parts.weekday} ${parts.day} ${parts.month}`;
                return (
                  <td key={key}>
                    <button
                      type="button"
                      data-day={key}
                      className={cx(styles.day, key === today && styles.today)}
                      tabIndex={key === tabStop ? 0 : -1}
                      disabled={!inRange(key)}
                      aria-pressed={key === value}
                      aria-current={key === today ? 'date' : undefined}
                      aria-label={
                        counts
                          ? t('adminReservations.days.chip', {
                              day: label,
                              count: t.plural('adminReservations.count', count),
                            })
                          : label
                      }
                      onFocus={() => setFocused(key)}
                      onClick={() => onPick(key)}
                    >
                      {parts.day}
                      {count > 0 && <span className={styles.dot} aria-hidden="true" />}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
