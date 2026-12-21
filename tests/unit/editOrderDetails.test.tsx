import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EditOrderDetails } from '@/components/admin/orders/EditOrderDetails';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { AdminBranch } from '@/types/admin';
import type { Order } from '@/types/order';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * A phone delivery's details: once its bill is paid, the form says a dearer area keeps the fee
 * it has (the backend doesn't charge more on a paid bill, audit H3).
 */

vi.mock('@/context/ToastContext', async (original) => ({
  ...(await original<object>()),
  useToast: () => ({ showToast: () => undefined }),
}));

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['orders.take'],
} as unknown as AdminBranch;

const delivery = (paid: boolean) =>
  ({
    id: 'A107',
    mode: 'delivery',
    customerName: 'Sita',
    customerPhone: '9811122233',
    placedAt: '2026-12-17T07:30:00Z',
    status: 'received',
    items: [],
    itemTotal: 299,
    total: 344,
    timeline: [],
    delivery: {
      address: { line: '12 Lake Road', area: 'Domlur', label: 'home' },
      zoneId: 'near',
      fee: 30,
    },
    payment: {
      status: paid ? 'paid' : 'unpaid',
      method: 'cod',
      paid: paid ? 344 : 0,
      transactions: paid
        ? [
            {
              id: 'A107-T1',
              kind: 'payment',
              amount: 344,
              channel: 'inPerson',
              method: 'cash',
              at: '2026-12-17T08:00:00Z',
            },
          ]
        : [],
    },
  }) as unknown as Order;

const show = (order: Order) =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        <EditOrderDetails order={order} onDone={() => undefined} />
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );
const LINE = /This bill is paid\. A dearer area keeps the delivery fee it has/;

describe("a phone delivery's details", () => {
  it('says a dearer area keeps the fee once the bill is paid', async () => {
    show(delivery(true));
    expect(await screen.findByText(LINE)).toBeTruthy();
  });

  it('says nothing of the kind while it is unpaid', async () => {
    show(delivery(false));
    await screen.findByText(/Change what the caller asked for/);
    expect(screen.queryByText(LINE)).toBeNull();
  });
});
