import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ApiError } from '@/api/client';
import { MoveTableDialog } from '@/components/admin/tables/MoveTableDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch, AdminTableDetail } from '@/types/admin';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Moving seated booked guests (audit M21, API ADR-114): when the new table is booked before
 * their own booking ends, the server refuses with 409 table_taken naming that booking. Staff
 * read which booking is in the way and pick another table, instead of a general failure.
 */

const LATER = '2026-10-15T14:45:00.000Z';
const refused = new ApiError(409, 'x', {
  error: 'table_taken',
  table: 3,
  reservation: { id: 'R1002', guestName: 'Asha Rao', at: LATER },
} as never);
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useMoveTable: () => ({
    mutate: (_vars: unknown, options?: { onError?: (error: unknown) => void }) =>
      options?.onError?.(refused),
    isPending: false,
  }),
}));
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useFloorPlan: () => ({
    isPending: false,
    data: {
      floors: [
        {
          id: 'main',
          name: 'Main room',
          tables: [{ table: 3, seats: 4, status: 'available', disabled: false }],
        },
      ],
    },
  }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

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
  permissions: ['tables.move'],
} as unknown as AdminBranch;

describe('moving seated booked guests (audit M21)', () => {
  it('names the booking in the way, instead of a general failure', () => {
    render(
      <ApiTestProvider>
        <ToastProvider>
          <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
            <MoveTableDialog detail={{ table: 1 } as AdminTableDetail} onClose={vi.fn()} />
          </AdminWorkspaceProvider>
        </ToastProvider>
      </ApiTestProvider>,
    );
    fireEvent.click(screen.getByText('Table 3'));
    fireEvent.click(screen.getByText('Guest asked'));
    fireEvent.click(screen.getByRole('button', { name: 'Move to Table 3' }));
    expect(
      screen.getByText(/Table 3 is booked for Asha Rao at .+, before these guests'/),
    ).toBeTruthy();
    expect(screen.queryByText("Couldn't move the table. Try again.")).toBeNull();
  });
});
