import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/api/endpoints';
import { useTakeCounterSale } from '@/api/mutations';
import { OrderPad } from '@/components/admin/orderPad/OrderPad';
import { useDeviceSwitch } from '@/components/admin/orderPad/useDeviceSwitch';
import { OrderDetailDialog } from '@/components/admin/orders/OrderDetailDialog';
import { OrderListItem } from '@/components/admin/orders/OrderListItem';
import { BillDoc, PrintPlaceContext } from '@/components/admin/payments/PaymentDocs';
import { AdminWorkspaceProvider, useAdminWorkspace } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import { defaultConfig } from '@/lib/cartLine';
import type { AdminBranch } from '@/types/admin';
import type { Dish } from '@/types/menu';
import type { Order, OrderItem } from '@/types/order';
import { ApiTestProvider, testBranch, testMenu } from '../apiState';

/*
 * A counter sale once it's saved (API ADR-132): how the lists and its own window show it, handing
 * it over at any time, its token on the printed bill, and changing one saved unpaid.
 */

vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => true,
}));
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useCashRegister: () => ({ data: undefined }),
  useReservations: () => ({ data: undefined }),
}));
vi.mock('@/hooks/useAdminSession', async (original) => ({
  ...(await original<object>()),
  useAdminToken: () => 'token',
}));
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.stubGlobal(
  'fetch',
  vi.fn(() => Promise.reject(new TypeError('offline'))),
);

const base = testBranch();
/** A branch whose takeaway orders have a minimum. */
const region = {
  ...base,
  modes: { ...base.modes, takeaway: { ...base.modes.takeaway, minOrder: 1000 } },
};
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['orders.take', 'payments.collect', 'service.respond'],
} as unknown as AdminBranch;
const wrapper = ({ children }: { children: ReactNode }) => (
  <ApiTestProvider>
    <ToastProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        {children}
      </AdminWorkspaceProvider>
    </ToastProvider>
  </ApiTestProvider>
);

const kebab = testMenu().getDish('dahi-kebab') as Dish;
const item = {
  dishSlug: kebab.slug,
  name: kebab.name,
  veg: true,
  quantity: 1,
  unitPrice: kebab.price,
  details: [],
  config: defaultConfig(kebab),
} as OrderItem;
const sale = (extra: Partial<Order> = {}): Order => ({
  id: 'UDY-104',
  token: 12,
  branchId: region.id,
  mode: 'takeaway',
  counter: true,
  customerName: 'Walk-in',
  placedBy: 'other',
  placedAt: '2026-12-30T10:00:00.000Z',
  status: 'received',
  items: [item],
  itemTotal: 289,
  total: 303,
  payment: { method: 'pickup', status: 'unpaid', transactions: [] },
  timeline: [],
  ...extra,
});
const paid = (extra: Partial<Order> = {}) =>
  sale({ payment: { method: 'pickup', status: 'paid', paid: 303, transactions: [] }, ...extra });

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const isPrimary = (name: string | RegExp) => button(name).className.includes('primary');

describe('on the Orders list', () => {
  const show = (order: Order, onAction = () => {}) =>
    render(<OrderListItem order={order} now={null} onOpen={() => {}} onAction={onAction} />, {
      wrapper,
    });

  it('has a Counter tag, not Phone, and says what it needs', () => {
    const onAction = vi.fn();
    show(paid(), onAction);
    expect(screen.getByText('Counter')).toBeInTheDocument();
    expect(screen.queryByText('Phone')).toBeNull();
    expect(screen.getByText('Token 12')).toBeInTheDocument();
    fireEvent.click(button('Handed over: order UDY-104'));
    expect(onAction).toHaveBeenCalledWith('handOver');
  });

  it('keeps Phone for phone orders', () => {
    show({ ...sale(), counter: undefined, byPhone: true } as Order);
    expect(screen.getByText('Phone')).toBeInTheDocument();
    expect(screen.queryByText('Counter')).toBeNull();
    // Not ready: nothing to do yet.
    expect(screen.queryByRole('button', { name: /^Handed over/ })).toBeNull();
  });
});

describe('its own window', () => {
  const show = (order: Order) =>
    render(<OrderDetailDialog order={order} onClose={() => {}} onChangeItems={() => {}} />, {
      wrapper,
    });

  it('can be handed over before the kitchen says it’s ready', () => {
    const served = vi.spyOn(api, 'markOrderServed').mockResolvedValue(paid() as never);
    show(paid());
    expect(isPrimary('Handed over')).toBe(true);
    fireEvent.click(button('Handed over'));
    return waitFor(() => {
      expect(served).toHaveBeenCalledWith('token', region.id, 'UDY-104', { round: undefined });
    });
  });

  it('asks for the money first', () => {
    show(sale());
    expect(isPrimary(/^Collect payment/)).toBe(true);
    expect(isPrimary('Handed over')).toBe(false);
    // The food isn't ready: collecting doesn't hand it over by itself.
    expect(screen.queryByRole('button', { name: /^Collect and hand over/ })).toBeNull();
  });

  it('has no caller’s details to edit, and is done once handed over', () => {
    const { unmount } = show(sale());
    expect(screen.queryByRole('button', { name: 'Edit details' })).toBeNull();
    unmount();
    show(paid({ status: 'pickedUp' }));
    expect(screen.queryByRole('button', { name: 'Handed over' })).toBeNull();
  });

  it('leaves other takeaway orders as they were', () => {
    show({ ...paid(), counter: undefined, byPhone: true } as Order);
    expect(screen.queryByRole('button', { name: 'Handed over' })).toBeNull();
  });
});

describe('changing one saved unpaid', () => {
  it('says it’s a counter sale and has no minimum order', () => {
    const target = (order: Order) => ({
      kind: 'edit' as const,
      mode: 'takeaway' as const,
      order,
      round: { number: 1, items: [item] },
    });
    const { unmount } = render(<OrderPad target={target(sale())} onClose={() => {}} />, {
      wrapper,
    });
    expect(screen.getByText('Walk-in · Counter sale')).toBeInTheDocument();
    expect(screen.queryByText(/the minimum order is/)).toBeNull();
    unmount();
    // A phone order still has both.
    render(
      <OrderPad
        target={target({ ...sale(), counter: undefined, byPhone: true } as Order)}
        onClose={() => {}}
      />,
      { wrapper },
    );
    expect(screen.getByText('Walk-in · Phone order · Takeaway')).toBeInTheDocument();
    expect(screen.getByText(/the minimum order is/)).toBeInTheDocument();
  });
});

describe('the printed bill', () => {
  function Bill({ order }: { order: Order }) {
    return (
      <PrintPlaceContext value={useAdminWorkspace()}>
        <BillDoc orders={[order]} />
      </PrintPlaceContext>
    );
  }
  const token = () => screen.queryByText('Token')?.nextElementSibling?.textContent;

  it('has the token of a counter sale while its customer waits, and only of one', () => {
    render(<Bill order={paid()} />, { wrapper });
    expect(token()).toBe('12');
    cleanup();
    // Given at once, or handed over since: nobody waits for a number.
    render(<Bill order={{ ...paid(), status: 'pickedUp' }} />, { wrapper });
    expect(token()).toBeUndefined();
    cleanup();
    render(<Bill order={{ ...paid(), counter: undefined } as Order} />, { wrapper });
    expect(token()).toBeUndefined();
  });
});

describe('taking a counter sale', () => {
  it('has its answer without waiting for the lists to be read again', async () => {
    vi.spyOn(api, 'takeCounterSale').mockResolvedValue(paid() as never);
    const client = new QueryClient();
    const read = vi.spyOn(client, 'invalidateQueries').mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useTakeCounterSale(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    act(() =>
      result.current.mutate({
        branchId: region.id,
        body: { customerName: 'Walk-in', lines: [], idempotencyKey: 'key-1' },
      }),
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(read).toHaveBeenCalled();
  });
});

describe('a switch kept on the device', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('is the same everywhere it shows, and remembered', () => {
    const one = renderHook(() => useDeviceSwitch('switch-a'));
    const two = renderHook(() => useDeviceSwitch('switch-a'));
    const other = renderHook(() => useDeviceSwitch('switch-b'));
    act(() => one.result.current[1](true));
    expect(two.result.current[0]).toBe(true);
    expect(other.result.current[0]).toBe(false);
    expect(window.localStorage.getItem('switch-a')).toBe('on');
    act(() => two.result.current[1](false));
    expect(one.result.current[0]).toBe(false);
  });

  it('still works on this page when the device keeps nothing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { result } = renderHook(() => useDeviceSwitch('switch-c'));
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
  });
});
