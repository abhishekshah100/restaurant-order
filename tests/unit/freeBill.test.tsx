import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { OrderDetailDialog } from '@/components/admin/orders/OrderDetailDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import { isFreeBill } from '@/lib/adminOrders';
import type { AdminBranch } from '@/types/admin';
import type { Order, PaymentTransaction } from '@/types/order';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * A bill discounted to nothing (audit M7, API ADR-104): the server counts it as settled, so it
 * leaves "To collect" and the Collect screen. While nothing was paid, the order itself lists its
 * discounts, each with Take off, so a mistake can still be put right; and cancelling it doesn't
 * need the package's refunds (nothing was paid).
 */

const remove = vi.fn(() => Promise.resolve());
vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
}));
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useRemoveDiscount: () => ({ mutateAsync: remove, isPending: false }),
}));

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
  permissions: ['orders.take', 'orders.view', 'orders.cancel', 'discounts.give'],
  // A package without refunds.
  features: ['discounts'],
} as unknown as AdminBranch;

const PLACED = new Date().toISOString();
const item = {
  dishSlug: 'dal-makhani',
  name: 'Dal Makhani',
  veg: true,
  quantity: 2,
  details: [],
  unitPrice: 299,
};
const payment: PaymentTransaction = {
  id: 'A107-T1',
  kind: 'payment',
  channel: 'inPerson',
  method: 'cash',
  amount: 100,
  at: PLACED,
};

const order = (over: { total?: number; transactions?: PaymentTransaction[] } = {}) =>
  ({
    id: 'A107',
    branchId: region.id,
    mode: 'dineIn',
    table: 2,
    customerName: 'Asha',
    placedBy: 'other',
    placedAt: PLACED,
    status: 'received',
    items: [item],
    itemTotal: 598,
    total: over.total ?? 0,
    discounts: [
      {
        kind: 'manual',
        id: 'd1',
        scope: 'bill',
        percent: 100,
        reason: 'staffMeal',
        by: 'Asha',
        at: PLACED,
        amount: 598,
      },
    ],
    timeline: [{ status: 'received', time: '', at: PLACED }],
    rounds: [
      {
        number: 1,
        placedAt: PLACED,
        status: 'received',
        items: [item],
        timeline: [{ status: 'received', time: '', at: PLACED }],
        changeableUntil: PLACED,
      },
    ],
    payment: { status: 'paid', method: 'counter', transactions: over.transactions ?? [] },
  }) as unknown as Order;

const show = (o: Order) =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <OrderDetailDialog order={o} onClose={vi.fn()} />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );

beforeEach(() => remove.mockClear());

describe('a bill discounted to nothing', () => {
  it('is one with nothing to pay and nothing paid, not cancelled', () => {
    expect(isFreeBill(order())).toBe(true);
    expect(isFreeBill(order({ transactions: [payment] }))).toBe(false);
    expect(isFreeBill(order({ total: 314 }))).toBe(false);
    expect(isFreeBill({ ...order(), status: 'cancelled' })).toBe(false);
  });

  it('lists its discount on the order, with Take off', async () => {
    show(order());
    fireEvent.click(await screen.findByRole('button', { name: 'Take off' }));
    expect(remove).toHaveBeenCalledWith({ branchId: region.id, orderId: 'A107', discountId: 'd1' });
    // Nothing was paid: it can be cancelled without the package's refunds.
    expect(screen.getByRole('button', { name: /Cancel order/ })).toBeTruthy();
  });

  it('keeps its discount once money was taken (it went back when the bill fell to nothing)', async () => {
    const back: PaymentTransaction = {
      ...payment,
      id: 'A107-T2',
      kind: 'refund',
      reason: 'changed',
    };
    show(order({ transactions: [payment, back] }));
    expect(await screen.findByRole('button', { name: /Cancel order/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Take off' })).toBeNull();
  });
});
