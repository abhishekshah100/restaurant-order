import { isApiError } from '@/api/client';
import { failedMessage } from '@/api/formErrors';
import { useContent } from '@/api/hooks';
import { useChangeDeposit, useRecordDeposit, useSaveReservation } from '@/api/mutations';
import { useToast } from '@/context/ToastContext';
import { reservationInput, type ReservationForm } from '@/lib/reservations';
import type { Reservation } from '@/types/admin';
import type { useProofPhotos } from '../payments/useProofPhotos';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import { ADVANCE_PROOFS, type AdvanceInput } from './AdvanceFields';
import { useReservationText } from './useReservationText';

/**
 * Saves a booking, then its advance (a new one, or a held one's new amount). The booking stays
 * when only the advance fails: the toast says to record it from the booking.
 */
export function useSaveBooking({
  editing,
  auto,
  advance,
  proofs,
  onClose,
}: {
  editing: Reservation | undefined;
  /** The tables were chosen by itself, not by staff. */
  auto: boolean;
  advance: AdvanceInput;
  proofs: ReturnType<typeof useProofPhotos>;
  onClose: () => void;
}) {
  const t = useContent('common');
  const { branch, clock, money } = useAdminWorkspace();
  const { showToast } = useToast();
  const text = useReservationText();
  const save = useSaveReservation();
  const record = useRecordDeposit();
  const changeDeposit = useChangeDeposit();
  const saveBooking = async ({
    booking,
    advanceDue,
    heldTo,
  }: {
    booking: ReservationForm;
    /** An advance to record (0: none). */
    advanceDue: number;
    /** The held advance's new amount, when it changed. */
    heldTo: number | undefined;
  }) => {
    let saved: Reservation;
    try {
      saved = await save.mutateAsync({
        branchId: branch.id,
        id: editing?.id,
        body: reservationInput(booking),
      });
    } catch (error) {
      // Read again by now, so the best fit is another table, or the one picked says it's booked.
      const chosenTaken = auto && isApiError(error, 'table_taken');
      showToast(
        chosenTaken ? t('adminReservations.editor.chosenTaken') : text.error(error, booking.tables),
        { tone: 'error' },
      );
      return;
    }
    const booked = editing
      ? t('adminReservations.toast.updated', { id: saved.id })
      : t('adminReservations.toast.created', {
          tables: text.tables(saved.tables ?? [saved.table]),
          name: saved.guestName,
          time: clock.dateTime(saved.at),
        });
    if (heldTo) {
      try {
        await changeDeposit.mutateAsync({
          branchId: branch.id,
          id: saved.id,
          body: { amount: heldTo },
        });
      } catch (error) {
        // The booking is saved: only the advance kept its old amount.
        const reason = isApiError(error, 'register_closed')
          ? t('adminReservations.deposit.registerClosed')
          : failedMessage(t, error, t('adminReservations.deposit.failed'));
        showToast(t('adminReservations.editor.advance.notChanged', { id: saved.id, reason }), {
          tone: 'error',
        });
        onClose();
        return;
      }
      showToast(
        t('adminReservations.editor.advance.changed', {
          booking: booked,
          amount: money.format(heldTo),
        }),
        { tone: 'success' },
      );
      onClose();
      return;
    }
    if (advanceDue > 0) {
      const photos = advance.method === 'cash' ? [] : proofs.keysOf(ADVANCE_PROOFS);
      try {
        await record.mutateAsync({
          branchId: branch.id,
          id: saved.id,
          body: {
            amount: advanceDue,
            method: advance.method,
            ...(photos.length > 0 ? { proofs: photos } : {}),
          },
        });
      } catch (error) {
        // The booking is made: only the advance is missing, to record from the booking.
        const reason = isApiError(error, 'register_closed')
          ? t('adminReservations.deposit.registerClosed')
          : failedMessage(t, error, t('adminReservations.deposit.failed'));
        showToast(t('adminReservations.editor.advance.notRecorded', { id: saved.id, reason }), {
          tone: 'error',
        });
        onClose();
        return;
      }
    }
    showToast(
      advanceDue > 0
        ? t('adminReservations.editor.advance.recorded', {
            booking: booked,
            amount: money.format(advanceDue),
          })
        : booked,
      { tone: 'success' },
    );
    onClose();
  };
  return {
    saveBooking,
    saving: save.isPending || record.isPending || changeDeposit.isPending,
  };
}
