import { useState } from 'react';
import { useContent } from '@/api/hooks';
import { useSetReservationStatus } from '@/api/mutations';
import { useToast } from '@/context/ToastContext';
import { bookingTables } from '@/lib/reservations';
import type { Reservation, ReservationStatus } from '@/types/admin';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { freeFirst } from '../tables/FreeTableButton';
import { useReservationText } from './useReservationText';

/**
 * Seat, cancel, mark a no-show or restore a booking, with a toast saying what happened (or why
 * it couldn't). `busy` says which booking and change is on its way. Seating at a table staff have
 * just freed waits for that to be sent first (freeFirst).
 */
export function useReservationStatus() {
  const t = useContent('common');
  const { branch } = useAdminWorkspace();
  const { showToast } = useToast();
  const text = useReservationText();
  const mutation = useSetReservationStatus();
  /** The booking being seated while its table is freed. */
  const [freeingFor, setFreeingFor] = useState<string | null>(null);

  const set = (r: Reservation, status: ReservationStatus, onDone?: () => void) => {
    const freeing = status === 'seated' ? freeFirst(branch.id, bookingTables(r)) : undefined;
    if (!freeing) {
      change(r, status, onDone);
      return;
    }
    setFreeingFor(r.id);
    void freeing.then(() => {
      setFreeingFor(null);
      change(r, status, onDone);
    });
  };

  const change = (r: Reservation, status: ReservationStatus, onDone?: () => void) =>
    mutation.mutate(
      { branchId: branch.id, id: r.id, body: { status } },
      {
        onSuccess: () => {
          showToast(
            t(`adminReservations.toast.${status}`, {
              id: r.id,
              name: r.guestName,
              tables: text.tables(bookingTables(r)),
            }),
            { tone: 'success' },
          );
          onDone?.();
        },
        onError: (error) => showToast(text.error(error, bookingTables(r)), { tone: 'error' }),
      },
    );

  const busy = (r: Reservation, status?: ReservationStatus) =>
    (freeingFor === r.id && (status === undefined || status === 'seated')) ||
    (mutation.isPending &&
      mutation.variables?.id === r.id &&
      (status === undefined || mutation.variables.body.status === status));

  return { set, busy };
}
