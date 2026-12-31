import { useContent } from '@/api/hooks';
import { MAX_TABLES, tableChoices, type ReservationForm } from '@/lib/reservations';
import type { Reservation } from '@/types/admin';
import { useAdminWorkspace } from '../shell/AdminWorkspace';

/**
 * The tables of a booking being made: which are free at its time, the best fit chosen until
 * staff tap their own (`auto`), whether they seat the party, and a table booked since.
 */
export function useTableChoice({
  form,
  set,
  auto,
  setAuto,
  floors,
  reservations,
  editing,
  now,
}: {
  form: ReservationForm;
  set: (fields: Partial<ReservationForm>) => void;
  auto: boolean;
  setAuto: (auto: boolean) => void;
  /** Undefined: not read yet. */
  floors: Parameters<typeof tableChoices>[0] | undefined;
  reservations: readonly Reservation[] | undefined;
  editing: Reservation | undefined;
  now: Date;
}) {
  const t = useContent('common');
  const { clock } = useAdminWorkspace();
  // Which tables are free is known once the floor and the bookings are read.
  const tablesRead = floors !== undefined && reservations !== undefined;
  const areas = tableChoices(floors ?? [], reservations ?? [], form, editing?.id, now);
  const choices = areas.flatMap((a) => a.tables);
  const suggested = tablesRead
    ? choices
        .filter((c) => c.bestFit)
        .map((c) => c.table)
        .sort((a, b) => a - b)
    : [];
  const booking: ReservationForm = auto ? { ...form, tables: suggested } : form;
  const picked = choices.filter((c) => booking.tables.includes(c.table));
  const seats = picked.reduce((sum, c) => sum + c.seats, 0);
  const short = Math.max(0, form.partySize - seats);
  const sameAsSuggested =
    suggested.length === booking.tables.length &&
    suggested.every((n) => booking.tables.includes(n));
  // A table staff picked that is booked at the time picked since.
  const clash = picked.find((c) => c.clash);
  const clashText =
    clash?.clash &&
    t('adminReservations.toast.taken', {
      table: clash.table,
      name: clash.clash.guestName,
      time: clock.dateTime(clash.clash.at),
    });

  /**
   * A table tapped: on or off; one in another area starts the party again there. The first tap
   * on the tables chosen for staff starts their own pick, with that table.
   */
  const toggleTable = (table: number, areaId: string) => {
    if (auto) {
      setAuto(false);
      set({ tables: [table] });
      return;
    }
    if (form.tables.includes(table)) {
      set({ tables: form.tables.filter((n) => n !== table) });
      return;
    }
    // One booked then can't be tapped off: the next pick drops it.
    const kept = form.tables.filter((n) => !picked.some((c) => c.table === n && c.clash));
    const areaOf = (n: number) => areas.find((a) => a.tables.some((c) => c.table === n))?.id;
    const sameArea = kept.every((n) => areaOf(n) === areaId);
    if (!sameArea) set({ tables: [table] });
    else if (kept.length < MAX_TABLES) set({ tables: [...kept, table] });
  };

  return {
    areas,
    tablesRead,
    suggested,
    /** The best fit is chosen again. */
    pickSuggested: () => {
      setAuto(true);
      set({ tables: [] });
    },
    clearTables: () => set({ tables: [] }),
    booking,
    seats,
    short,
    sameAsSuggested,
    clash,
    clashText,
    toggleTable,
  };
}
