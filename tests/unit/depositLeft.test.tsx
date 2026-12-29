import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { DepositLeft } from '@/components/admin/reservations/DepositLeft';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import { paidSince } from '@/lib/adminTables';
import { DOUBLE_TAP_MS } from '@/lib/constants';
import type { AdminBranch, Reservation } from '@/types/admin';
import type { Order } from '@/types/order';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * What's left of a seated party's advance: Refund and Keep it show once they've paid a bill or
 * left. A party that has just sat down still needs it for its bill, so there it takes asking first.
 */

const settled: unknown[] = [];
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useSettleDeposit: () => ({
    isPending: false,
    mutate: (vars: { body: unknown }) => settled.push(vars.body),
  }),
}));

const region = testBranch();
const SEATED = '2026-10-15T13:30:00.000Z';
function show(
  where: Partial<Reservation> = {},
  done = false,
  permissions = ['reservations.manage'],
) {
  const booking = {
    id: 'R1012',
    status: 'seated',
    seatedAt: SEATED,
    here: [4],
    deposit: { amount: 500, method: 'card', at: '', status: 'held' },
    ...where,
  } as Reservation;
  const branch = { ...region, permissions } as unknown as AdminBranch;
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <DepositLeft booking={booking} done={done} />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );
}
const buttons = () => screen.queryAllByRole('button').map((b) => b.textContent);
const tap = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const deposit = { amount: 500, method: 'card', at: '', status: 'held' as const };

beforeEach(() => {
  settled.length = 0;
});

describe("what's left of a seated party's advance", () => {
  it('waits for their bill when they have just sat down: refunding it takes asking first', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    show();
    expect(screen.getByText(/It comes off their bill when you collect/)).toBeTruthy();
    expect(buttons()).toEqual(['Refund or keep it']);
    tap('Refund or keep it');
    expect(screen.getByText(/Then it can't come off their bill/)).toBeTruthy();
    expect(buttons()).toEqual(['Refund ₹500', 'Keep it', 'Not yet']);
    // A double tap isn't an answer.
    tap('Refund ₹500');
    tap('Keep it');
    expect(settled).toEqual([]);
    tap('Not yet');
    expect(buttons()).toEqual(['Refund or keep it']);
    tap('Refund or keep it');
    act(() => vi.advanceTimersByTime(DOUBLE_TAP_MS));
    tap('Refund ₹500');
    expect(settled).toEqual([{ outcome: 'refunded' }]);
    vi.useRealTimers();
  });

  it.each([
    ['they have paid at the table', {}, true],
    ['a bill used some of it', { deposit: { ...deposit, used: 200 } }, false],
    ['they have left', { here: [] }, false],
  ])('takes one tap once %s', (_when, where, done) => {
    show(where, done);
    expect(screen.getByText(/Everyone has paid\?/)).toBeTruthy();
    expect(buttons()).toHaveLength(2);
    tap('Keep it');
    expect(settled).toEqual([{ outcome: 'kept' }]);
  });

  it('only says so to staff who may not change bookings', () => {
    show({}, false, ['orders.take']);
    expect(screen.getByText(/It comes off their bill/)).toBeTruthy();
    expect(buttons()).toEqual([]);
  });

  it('counts only a bill of their own as paid', () => {
    const order = (placedAt: string, last?: string) =>
      ({ placedAt, ...(last ? { rounds: [{ placedAt: last }] } : {}) }) as unknown as Order;
    const BEFORE = '2026-10-15T13:00:00.000Z';
    const AFTER = '2026-10-15T14:00:00.000Z';
    expect(paidSince({ orders: [] }, SEATED)).toBe(false);
    expect(paidSince({ orders: [], paidAt: AFTER }, SEATED)).toBe(true);
    // The guests before them paid; one bill of theirs still waits to be served.
    expect(paidSince({ orders: [order(BEFORE)], paidAt: BEFORE }, SEATED)).toBe(false);
    expect(paidSince({ orders: [order(AFTER)] }, SEATED)).toBe(true);
    expect(paidSince({ orders: [order(BEFORE, AFTER)] }, SEATED)).toBe(true);
  });
});
