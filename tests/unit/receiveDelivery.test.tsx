import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { ReceiveDialog } from '@/components/admin/purchasing/ReceiveDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import type { PurchaseOrder } from '@/types/purchasing';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * Receiving a delivery (batch 1b): "No orders are on the way" is only said once the orders have
 * been read, and an order is checked in as it is now, not as an earlier copy had it. Otherwise
 * the same delivery is counted, and billed, twice.
 */

const order = (received: number): PurchaseOrder => ({
  id: 'o7',
  number: 7,
  supplier: { id: 's1', name: 'Sharma Traders' },
  status: received > 0 ? 'partly_received' : 'sent',
  createdAt: '2026-12-20T10:00:00Z',
  needsApproval: false,
  lines: ['Onion', 'Tomato'].map((name, i) => ({
    id: `l${i}`,
    ingredientId: `i${i}`,
    name,
    pack: { name: 'Bag', size: 10, unit: 'kg' },
    quantity: 2,
    received: i === 0 ? received : 0,
    taxRate: 0,
  })),
});

/** How the server answers each read; `hold` keeps the answers back until it's called. */
let orders: () => Promise<{ orders: PurchaseOrder[] }>;
let one: () => Promise<PurchaseOrder>;
const later = <T,>(value: T) => {
  let answer = () => {};
  const promise = new Promise<T>((resolve) => {
    answer = () => resolve(value);
  });
  return { promise, answer: () => act(async () => answer()) };
};
vi.mock('@/api/endpoints', async (original) => {
  const { api } = await original<{ api: object }>();
  return {
    api: {
      ...api,
      purchaseOrders: () => orders(),
      purchaseOrder: () => one(),
      suppliers: () => Promise.resolve({ suppliers: [] }),
      ingredients: () => Promise.resolve({ ingredients: [], categories: [] }),
    },
  };
});
vi.mock('@/hooks/useAdminSession', async (original) => ({
  ...(await original<object>()),
  useAdminToken: () => 'token',
}));
// jsdom has no ResizeObserver (the dialogs' scroll hints watch their size).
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
  permissions: ['purchase.receive'],
  features: [],
} as unknown as AdminBranch;

/** What an earlier page read, still kept in the browser. */
function Earlier({ copy }: { copy: PurchaseOrder }) {
  const client = useQueryClient();
  client.setQueryData(['admin', 'purchasing', region.id, 'orders', {}, 'token'], {
    orders: [copy],
  });
  client.setQueryData(['admin', 'purchasing', region.id, 'order', copy.id, 'token'], copy);
  return null;
}
const show = (props: { orderId?: string; earlier?: PurchaseOrder } = {}) =>
  render(
    <ApiTestProvider>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          {props.earlier && <Earlier copy={props.earlier} />}
          <ReceiveDialog orderId={props.orderId} onClose={() => {}} />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </ApiTestProvider>,
  );
const NONE = /^No orders are on the way/;

beforeEach(() => {
  orders = () => Promise.resolve({ orders: [order(0)] });
  one = () => Promise.resolve(order(0));
});

describe('what arrived', () => {
  it('says it is looking while the orders load, never that there are none', async () => {
    const answer = later({ orders: [order(0)] });
    orders = () => answer.promise;
    show();
    expect(await screen.findByText('Looking for orders on the way…')).toBeInTheDocument();
    expect(screen.queryByText(NONE)).not.toBeInTheDocument();
    await answer.answer();
    expect(await screen.findByRole('button', { name: /^Sharma Traders/ })).toBeInTheDocument();
    expect(screen.queryByText('Looking for orders on the way…')).not.toBeInTheDocument();
  });

  it('says there are none once it knows', async () => {
    orders = () => Promise.resolve({ orders: [] });
    show();
    expect(await screen.findByText(NONE)).toBeInTheDocument();
  });

  it('offers Try again when they could not be read', async () => {
    orders = () => Promise.reject(new ApiError(403, 'x'));
    show();
    const said = await screen.findByRole('alert');
    expect(said).toHaveTextContent("Couldn't load the orders on the way.");
    expect(screen.queryByText(NONE)).not.toBeInTheDocument();
    orders = () => Promise.resolve({ orders: [order(0)] });
    fireEvent.click(within(said).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /^Sharma Traders/ })).toBeInTheDocument();
  });
});

describe('checking an order in', () => {
  it('lists what is still to come now, not what an earlier copy says', async () => {
    // Since it was read here, the onions were received on another device.
    const answer = later(order(2));
    one = () => answer.promise;
    show({ orderId: 'o7', earlier: order(0) });
    expect(await screen.findByText('Loading this order…')).toBeInTheDocument();
    expect(screen.queryByText('Onion')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save delivery' })).toBeDisabled();
    await answer.answer();
    expect(await screen.findByText('Tomato')).toBeInTheDocument();
    expect(screen.queryByText('Onion')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save delivery' })).toBeEnabled();
  });

  it('does not fall back to the earlier copy when it can’t be read', async () => {
    one = () => Promise.reject(new ApiError(403, 'x'));
    show({ orderId: 'o7', earlier: order(0) });
    const said = await screen.findByRole('alert');
    expect(said).toHaveTextContent("Couldn't load this order.");
    expect(screen.queryByText('Onion')).not.toBeInTheDocument();
    one = () => Promise.resolve(order(0));
    fireEvent.click(within(said).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Onion')).toBeInTheDocument();
  });
});
