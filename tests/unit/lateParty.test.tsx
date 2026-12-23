import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReservationDialog } from '@/components/admin/reservations/ReservationDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch, Reservation } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * A party marked a no-show that turns up late (audit M20, API ADR-113): while its booked time
 * still runs the booking offers Seat guests; Restore shows only where it can work (before the
 * booking's time), never on a past no-show, which the server refuses.
 */

// jsdom has no ResizeObserver (the dialog's scroll hints watch its size).
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['reservations.view', 'reservations.manage'],
  features: [],
} as unknown as AdminBranch;

const MIN = 60_000;
const AT = Date.parse('2026-10-15T13:30:00.000Z');
const booking = (fields: Partial<Reservation> = {}): Reservation => ({
  id: 'R1001',
  table: 6,
  guestName: 'Meera Iyer',
  phone: '9876543210',
  partySize: 4,
  at: new Date(AT).toISOString(),
  minutes: 90,
  status: 'noShow',
  createdAt: '2026-10-14T09:00:00.000Z',
  createdBy: 'Arjun Mehta',
  ...fields,
});

const show = (r: Reservation, now: number) =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <ReservationDialog reservation={r} now={now} onClose={vi.fn()} onEdit={vi.fn()} />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );

describe('a no-show that came late (audit M20)', () => {
  it('offers Seat guests while its booked time runs, and no Restore', () => {
    show(booking(), AT + 50 * MIN);
    expect(screen.getByRole('button', { name: 'Seat guests' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Restore booking' })).toBeNull();
    expect(screen.getByText(/Came after all\?/)).toBeTruthy();
  });

  it('offers nothing once its time is over (Restore would only fail)', () => {
    show(booking(), AT + 90 * MIN);
    expect(screen.queryByRole('button', { name: 'Seat guests' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Restore booking' })).toBeNull();
  });

  it('still offers Restore on a booking cancelled before its time', () => {
    show(booking({ status: 'cancelled' }), AT - 60 * MIN);
    expect(screen.getByRole('button', { name: 'Restore booking' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Seat guests' })).toBeNull();
  });
});
