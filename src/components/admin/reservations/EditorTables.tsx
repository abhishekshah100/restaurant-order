import { useContent } from '@/api/hooks';
import { Button } from '@/components/ui';
import { reservationErrors, type ReservationForm } from '@/lib/reservations';
import { TablePicker } from './TablePicker';
import { useReservationText } from './useReservationText';
import { useTableChoice } from './useTableChoice';
import styles from './ReservationEditor.module.css';

/** The booking's tables: whether the ones chosen seat the party, and every table to pick from. */
export function EditorTables({
  form,
  auto,
  choice,
  error,
}: {
  form: ReservationForm;
  /** The best fit is chosen by itself. */
  auto: boolean;
  choice: ReturnType<typeof useTableChoice>;
  error: ReturnType<typeof reservationErrors>['table'];
}) {
  const t = useContent('common');
  const text = useReservationText();
  const {
    areas,
    tablesRead,
    suggested,
    pickSuggested,
    clearTables,
    booking,
    seats,
    short,
    sameAsSuggested,
    clash,
    clashText,
    toggleTable,
  } = choice;
  return (
    <section className={`${styles.section} ${styles.tables}`} aria-labelledby="table-picker-label">
      <div className={styles.headingRow}>
        <h3 id="table-picker-label" className={styles.heading}>
          {t('adminReservations.editor.table')}
        </h3>
        <p className={styles.hint}>
          {!form.at
            ? t('adminReservations.editor.pickTimeFirst')
            : !tablesRead
              ? t('adminReservations.editor.loadingTables')
              : auto && suggested.length > 0
                ? t('adminReservations.editor.tableChosen')
                : t('adminReservations.editor.tableHint')}
        </p>
      </div>
      {form.at && tablesRead && (
        <div className={styles.seatsBar} data-short={short > 0 || Boolean(clash) || undefined}>
          <div className={styles.seatsText}>
            <p className={styles.seatsCount} aria-live="polite">
              {clashText ||
                (auto && suggested.length === 0
                  ? t('adminReservations.editor.noFit')
                  : booking.tables.length === 0
                    ? t('adminReservations.editor.seatsPicked', {
                        seats: 0,
                        party: form.partySize,
                      })
                    : short > 0
                      ? t('adminReservations.editor.seatsShort', {
                          seats,
                          count: short,
                          party: form.partySize,
                        })
                      : t('adminReservations.editor.seatsEnough', {
                          seats,
                          party: form.partySize,
                        }))}
            </p>
            {booking.tables.length > 0 && (
              <p className={styles.seatsTables}>{text.tables(booking.tables)}</p>
            )}
            <span className={styles.meter} aria-hidden="true">
              <span style={{ width: `${Math.min(100, (seats / form.partySize) * 100)}%` }} />
            </span>
          </div>
          <div className={styles.seatsActions}>
            {suggested.length > 0 && !sameAsSuggested && (
              <Button
                size="sm"
                variant={short > 0 || clash ? 'primary' : 'secondary'}
                iconStart="sparkle"
                onClick={pickSuggested}
              >
                {t('adminReservations.editor.useSuggested', {
                  tables: text.tables(suggested),
                })}
              </Button>
            )}
            {!auto && form.tables.length > 0 && (
              <button type="button" className={styles.clear} onClick={clearTables}>
                {t('adminReservations.editor.clearTables')}
              </button>
            )}
          </div>
        </div>
      )}
      <TablePicker
        areas={areas}
        value={booking.tables}
        disabled={!form.at}
        error={
          error === 'seats'
            ? t('adminReservations.editor.errors.seats', { count: short })
            : error && t('adminReservations.editor.errors.table')
        }
        onToggle={toggleTable}
      />
    </section>
  );
}
