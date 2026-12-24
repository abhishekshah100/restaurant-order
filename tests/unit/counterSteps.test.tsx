import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/api/client';
import { OrderDetailDialog } from '@/components/admin/orders/OrderDetailDialog';
import { useCollectChoice } from '@/components/admin/payments/CollectFields';
import { ShowQrButton } from '@/components/admin/payments/PaymentQrView';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { TableOrderCard } from '@/components/admin/tables/TableOrderCard';
import { ToastProvider } from '@/context/ToastContext';
import type { AdminBranch } from '@/types/admin';
import type { Order } from '@/types/order';
import { ApiTestProvider, testBranch } from '../apiState';

/*
 * The counter's fewer steps (batch 1a): a bill split evenly adds up to it exactly and stays one
 * payment, the QR's "Paid" is the form's own Collect, and Mark served on a table's order card.
 */

// Split payment is the backend's.
vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
}));
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useCashRegister: () => ({ data: undefined }),
  useReservations: () => ({ data: undefined }),
}));
const serve = vi.fn<(variables: { round?: number }) => Promise<unknown>>();
const collect = vi.fn<(variables: unknown) => Promise<unknown>>();
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useMarkServed: () => ({ isPending: false, mutateAsync: serve }),
  useCollectPayment: () => ({ isPending: false, mutateAsync: collect }),
}));

// jsdom doesn't lay anything out: the dialog only watches its size for scroll hints.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const base = testBranch();
const region = {
  ...base,
  payments: {
    ...base.payments,
    qrCodes: [{ method: 'upi', image: { src: '/qr.png', width: 400, height: 400 } }],
  },
} as unknown as typeof base;
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['payments.collect', 'service.respond'],
} as unknown as AdminBranch;
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <ApiTestProvider>
    <ToastProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        {children}
      </AdminWorkspaceProvider>
    </ToastProvider>
  </ApiTestProvider>
);
const order = (extra: Partial<Order> = {}) =>
  ({
    id: 'A105',
    mode: 'dineIn',
    table: 5,
    customerName: 'Asha',
    placedAt: '2026-10-15T07:30:00Z',
    status: 'served',
    items: [],
    itemTotal: 1000,
    total: 1000,
    timeline: [],
    payment: { status: 'pending', method: 'counter', paid: 0, transactions: [] },
    ...extra,
  }) as unknown as Order;

beforeEach(() => {
  serve.mockReset();
  serve.mockResolvedValue({});
  collect.mockReset();
  collect.mockResolvedValue({ id: 'A105' });
});

describe('split evenly', () => {
  it.each([2, 3, 4])('%i ways is one payment whose parts add up to the bill', (ways) => {
    const { result } = renderHook(() => useCollectChoice([order()]), { wrapper });
    act(() => result.current.parts.splitEvenly(ways));
    const { body, ready } = result.current;
    expect(ready).toBe(true);
    expect(body.due).toBe(1000);
    const parts = body.parts ?? [];
    expect(parts).toHaveLength(ways);
    expect(parts.reduce((sum, p) => sum + Math.round(p.amount * 100), 0)).toBe(100_000);
    // Equal shares, but for what doesn't divide.
    const amounts = parts.map((p) => p.amount);
    expect(Math.max(...amounts) - Math.min(...amounts)).toBeLessThan(0.05);
  });
});

describe('the payment QR', () => {
  const open = (collect?: { ready: boolean; submit: () => void }) => {
    render(<ShowQrButton method="upi" amount={500} collect={collect} />, { wrapper });
    fireEvent.click(screen.getByRole('button', { name: /^Show/ }));
  };

  it('collects from the QR, once, and closes it', () => {
    const submit = vi.fn();
    open({ ready: true, submit });
    fireEvent.click(screen.getByRole('button', { name: 'Paid · Collect ₹500' }));
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('cannot be pressed while the form is not ready, and is not there for an advance', () => {
    open({ ready: false, submit: vi.fn() });
    expect(screen.getByRole('button', { name: /^Paid/ })).toBeDisabled();
  });

  it('only collects a ready takeaway, as its button says: handing over stays its own tap', async () => {
    const onClose = vi.fn();
    render(
      <OrderDetailDialog
        order={order({ mode: 'takeaway', status: 'ready', table: undefined })}
        initialView="collect"
        onClose={onClose}
      />,
      { wrapper },
    );
    expect(await screen.findByRole('button', { name: /and hand over$/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'UPI' }));
    fireEvent.click(screen.getByRole('button', { name: /^Show .*QR/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Paid · Collect ₹1,000' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(collect).toHaveBeenCalledTimes(1);
    expect(serve).not.toHaveBeenCalled();
  });

  it('has no Paid where the form does not offer it', () => {
    open();
    expect(screen.queryByRole('button', { name: /^Paid/ })).toBeNull();
  });
});

describe('Mark served on the order card', () => {
  const card = (rounds: { number: number; status: string }[]) => (
    <TableOrderCard
      order={order({ rounds: rounds as unknown as Order['rounds'] })}
      onOpen={() => undefined}
      onAddItems={() => undefined}
      onNewOrder={() => undefined}
      onCollect={() => undefined}
    />
  );
  const mark = () => screen.queryByRole('button', { name: 'Mark order A105 served' });

  it('serves the ready round, goes at once, and is back for the next one or a refusal', async () => {
    const view = render(
      card([
        { number: 1, status: 'ready' },
        { number: 2, status: 'preparing' },
      ]),
      { wrapper },
    );
    fireEvent.click(mark() as HTMLElement);
    expect(serve.mock.calls.map(([v]) => v.round)).toEqual([1]);
    expect(mark()).toBeNull();

    view.rerender(
      card([
        { number: 1, status: 'served' },
        { number: 2, status: 'ready' },
      ]),
    );
    expect(mark()).not.toBeNull();
    serve.mockRejectedValue(new ApiError(500, 'x'));
    fireEvent.click(mark() as HTMLElement);
    expect(mark()).toBeNull();
    await waitFor(() => expect(mark()).not.toBeNull());
  });
});
