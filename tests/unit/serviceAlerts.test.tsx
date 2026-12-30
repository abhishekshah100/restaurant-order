import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, renderHook, screen, waitFor } from '@testing-library/react';
import { useServiceAlerts } from '@/components/admin/shell/useServiceAlerts';
import type { ServiceSummaryResponse } from '@/api/contracts';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranchService, AdminNewRound, AdminOrderSummary } from '@/types/admin';
import { ApiTestProvider } from '../apiState';

/* Floor staff alerts: a chime and a vibration for what's new, never for what was already there. */

const playChime = vi.fn(() => true);
vi.mock('@/components/kitchen/shell/kitchenSound', () => ({
  playChime: (...args: unknown[]) => playChime(...(args as [])),
  audioContext: () => null,
}));

const push = vi.fn();
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ push }),
}));

vi.mock('@/hooks/useAdminSession', async (original) => ({
  ...(await original<object>()),
  useAdminStaffId: () => 'anu',
  useAdminName: () => 'Anu',
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <ApiTestProvider>
    <ToastProvider>{children}</ToastProvider>
  </ApiTestProvider>
);

const order = (id: string, rounds: number[]): AdminOrderSummary => ({
  id,
  mode: 'dineIn',
  table: 6,
  customerName: 'Mr Rao',
  placedAt: '2026-10-28T13:00:00.000Z',
  status: rounds.length > 0 ? 'ready' : 'preparing',
  itemCount: 2,
  total: 617,
  due: 617,
  paymentStatus: 'unpaid',
  readyRounds: rounds.map((round) => ({
    round,
    itemCount: 1,
    readyAt: '2026-10-28T13:10:00Z',
    items: [{ name: 'Paneer Tikka', quantity: 1 }],
  })),
  rounds: rounds.map((number) => ({ number, status: 'ready' as const })),
});

const board = (orders: AdminOrderSummary[]): AdminBranchService => ({
  requests: [],
  doneRequests: [],
  orders,
  tables: [],
  counts: { waiterCalls: 0, billRequests: 0, readyToServe: 0, unpaid: 0 },
  generatedAt: '2026-10-28T13:10:00Z',
});

const read = vi.fn();

describe('useServiceAlerts', () => {
  beforeEach(() => {
    playChime.mockClear();
    push.mockClear();
    read.mockClear();
  });

  it('stays quiet for what is there on opening, then chimes and vibrates for a new ready round', async () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    const { rerender } = renderHook(
      ({ service, on }: { service: AdminBranchService; on: boolean }) =>
        useServiceAlerts(service, on, read),
      { wrapper, initialProps: { service: board([order('UDY-001', [1])]), on: true } },
    );
    await waitFor(() => expect(playChime).not.toHaveBeenCalled());

    rerender({ service: board([order('UDY-001', [1, 2])]), on: true });
    await waitFor(() => expect(playChime).toHaveBeenCalledWith('service'));
    expect(vibrate).toHaveBeenCalledTimes(1);
    // Open goes to the table it's for.
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(push).toHaveBeenCalledWith('/admin/dashboard/tables/view/?table=6');

    // Switched off on this device: nothing, even for something new.
    playChime.mockClear();
    rerender({ service: board([order('UDY-001', [1, 2]), order('UDY-002', [1])]), on: false });
    await waitFor(() => expect(playChime).not.toHaveBeenCalled());
  });
});

describe("useServiceAlerts: a guest's order", () => {
  const PLACED = '2026-10-28T13:10:00.000Z';
  const after = (minutes: number, seconds = 0) =>
    new Date(Date.parse(PLACED) + (minutes * 60 + seconds) * 1000).toISOString();

  const placed = (over: Partial<AdminNewRound> = {}): AdminNewRound => ({
    id: 'UDY-001',
    mode: 'dineIn',
    table: 6,
    round: 1,
    startAt: PLACED,
    ...over,
  });
  /** The floor as read `minutes` after the order was placed. */
  const floor = (
    newRounds: AdminNewRound[],
    minutes = 0,
    over: Partial<ServiceSummaryResponse> = {},
  ): ServiceSummaryResponse => ({
    ...board([]),
    newRounds,
    generatedAt: after(minutes),
    ...over,
  });

  beforeEach(() => {
    playChime.mockClear();
    push.mockClear();
    read.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A staff screen open on `first`; `next` is what it reads after. The last message shown. */
  function screenOn(first: ServiceSummaryResponse) {
    const { rerender } = renderHook(
      ({ service }: { service: ServiceSummaryResponse }) => useServiceAlerts(service, true, read),
      { wrapper, initialProps: { service: first } },
    );
    return {
      next: (service: ServiceSummaryResponse) => {
        playChime.mockClear();
        rerender({ service });
        return playChime.mock.calls.length;
      },
    };
  }

  it('rings for a new order and for dishes added later, and opens the table', () => {
    const { next } = screenOn(floor([placed()]));
    // There on opening: nothing.
    expect(playChime).not.toHaveBeenCalled();
    expect(next(floor([placed(), placed({ id: 'UDY-002', table: 7 })]))).toBe(1);
    expect(screen.getByText('New order at Table 7')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(push).toHaveBeenCalledWith('/admin/dashboard/tables/view/?table=7');

    const more = placed({ round: 2, startAt: after(1) });
    expect(next(floor([placed(), placed({ id: 'UDY-002', table: 7 }), more], 1))).toBe(1);
    expect(screen.getByText('Table 6 ordered more')).toBeVisible();
    // Read again with nothing new.
    expect(next(floor([placed(), placed({ id: 'UDY-002', table: 7 }), more], 2))).toBe(0);
  });

  it('names a takeaway or delivery order and opens it', () => {
    const takeaway = placed({ id: 'UDY-003', mode: 'takeaway', table: undefined });
    const delivery = placed({ id: 'UDY-004', mode: 'delivery', table: undefined });
    const { next } = screenOn(floor([]));
    expect(next(floor([takeaway]))).toBe(1);
    expect(screen.getByText('New takeaway order UDY-003')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(push).toHaveBeenCalledWith('/admin/dashboard/orders/?order=UDY-003');
    expect(next(floor([takeaway, delivery]))).toBe(1);
    expect(screen.getByText('New delivery order UDY-004')).toBeVisible();
    expect(next(floor([takeaway, delivery], 5))).toBe(1);
    expect(screen.getByText('Order UDY-003 is not started yet · and 1 more')).toBeVisible();
  });

  it('rings once more after 5 minutes if nobody has started it', () => {
    const { next } = screenOn(floor([]));
    expect(next(floor([placed()]))).toBe(1);
    expect(next(floor([placed()], 4.9))).toBe(0);
    expect(next(floor([placed()], 5))).toBe(1);
    expect(screen.getByText("Table 6's order is not started yet")).toBeVisible();
    expect(next(floor([placed()], 6))).toBe(0);
    // Started, then put back to New: it has rung already.
    expect(next(floor([], 7))).toBe(0);
    expect(next(floor([placed()], 8))).toBe(0);
  });

  it('counts a later pickup from when it should be started, and never one on paper', () => {
    const later = placed({ mode: 'takeaway', table: undefined, startAt: after(60) });
    const printed = placed({ id: 'UDY-002', table: 7, printed: true });
    const { next } = screenOn(floor([]));
    // Both ring as they come in.
    expect(next(floor([later, printed]))).toBe(1);
    expect(next(floor([later, printed], 30))).toBe(0);
    expect(next(floor([later, printed], 64))).toBe(0);
    expect(next(floor([later, printed], 65))).toBe(1);
    expect(screen.getByText('Order UDY-001 is not started yet')).toBeVisible();
  });

  it('is quiet on opening about orders already late', () => {
    const { next } = screenOn(floor([placed()], 20));
    expect(playChime).not.toHaveBeenCalled();
    expect(next(floor([placed()], 21))).toBe(0);
  });

  it('reads the floor again once an order is late, by the clock of the server', () => {
    vi.useFakeTimers();
    // Placed 2 minutes before this read, whatever this device's own clock says.
    const { next } = screenOn(floor([placed()], 2));
    // And 5 seconds more: the server may share a reading from before that long.
    vi.advanceTimersByTime(3 * 60_000 + 5_000 - 1);
    expect(read).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(read).toHaveBeenCalledTimes(1);
    // Started meanwhile: nothing left to look at, and no ring.
    expect(next(floor([], 5))).toBe(0);
    vi.advanceTimersByTime(60 * 60_000);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("leaves other waiters' tables to them", () => {
    const sections = [
      { table: 6, waiter: { id: 'anu', name: 'Anu' } },
      { table: 7, waiter: { id: 'bina', name: 'Bina' } },
    ];
    const at = (table: number | undefined, id: string) =>
      placed({ id, table, ...(table === undefined ? { mode: 'takeaway' as const } : {}) });
    const { next } = screenOn(floor([], 0, { sections }));
    const seven = at(7, 'UDY-007');
    expect(next(floor([seven], 0, { sections }))).toBe(0);
    // Nor when it's late.
    expect(next(floor([seven], 5, { sections }))).toBe(0);
    const [six, eight, takeaway] = [at(6, 'UDY-006'), at(8, 'UDY-008'), at(undefined, 'UDY-009')];
    expect(next(floor([six], 0, { sections }))).toBe(1);
    expect(next(floor([six, eight], 0, { sections }))).toBe(1);
    expect(next(floor([six, eight, takeaway], 0, { sections }))).toBe(1);
  });
});
