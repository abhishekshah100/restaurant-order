import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OrderDetailDialog } from '@/components/admin/orders/OrderDetailDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import type { Order } from '@/types/order';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * A refused delivery (audit M8, API ADR-110): a delivery counts as delivered once its expected
 * time passes. Unpaid, the server says it's delivered only by the clock (`deliveredByClock`),
 * and the order still offers Cancel order; any other delivered order doesn't.
 */

vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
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
  permissions: ['orders.take', 'orders.view', 'orders.cancel'],
  features: ['refunds'],
} as unknown as AdminBranch;

const PLACED = new Date().toISOString();
const item = {
  dishSlug: 'dal-makhani',
  name: 'Dal Makhani',
  veg: true,
  quantity: 1,
  details: [],
  unitPrice: 299,
};

const delivered = (over: Partial<Order> = {}) =>
  ({
    id: 'A108',
    branchId: region.id,
    mode: 'delivery',
    customerName: 'Asha',
    placedBy: 'other',
    placedAt: PLACED,
    status: 'delivered',
    items: [item],
    itemTotal: 299,
    total: 339,
    delivery: {
      address: { line: '12 Lake Road', area: 'Domlur', label: 'home' },
      zoneId: 'z1',
      zoneName: 'Near',
      fee: 40,
      expectedAt: PLACED,
    },
    timeline: [{ status: 'delivered', time: '', at: PLACED }],
    payment: { status: 'unpaid', method: 'cod', transactions: [] },
    ...over,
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

describe('a delivery past its time', () => {
  it('delivered only by the clock and unpaid: Cancel order is offered', async () => {
    show(delivered({ deliveredByClock: true }));
    expect(await screen.findByRole('button', { name: /Cancel order/ })).toBeTruthy();
  });

  it('any other delivered order: no Cancel order', async () => {
    show(delivered());
    await screen.findByRole('dialog');
    expect(screen.queryByRole('button', { name: /Cancel order/ })).toBeNull();
  });
});
