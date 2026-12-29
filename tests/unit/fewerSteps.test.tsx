import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ApiError } from '@/api/client';
import { OrderPad } from '@/components/admin/orderPad/OrderPad';
import { OrderDetailDialog } from '@/components/admin/orders/OrderDetailDialog';
import { BillActions } from '@/components/admin/requests/BillActions';
import { useReservationStatus } from '@/components/admin/reservations/useReservationStatus';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { FreeTableButton } from '@/components/admin/tables/FreeTableButton';
import { TableCollectDialog } from '@/components/admin/tables/TableCollectDialog';
import { FREE_UNDO_MS } from '@/lib/constants';
import type { AdminBranch, AdminTableDetail, Reservation } from '@/types/admin';
import type { Order } from '@/types/order';
import { ApiTestProvider, testBranch, testMenu } from '../apiState';

/*
 * Staff's fewer steps (batch 1a): the order pad sends from the menu and never loses the dishes
 * picked, a paid table is freed in one tap with Undo, a bill request is collected where it's
 * shown, and collecting can free the table or hand a takeaway over, only once it's paid.
 */

const calls: { name: string; variables: unknown }[] = [];
/** Actions the server refuses in a test. */
const refused = new Set<string>();
const mutation = (name: string, answer: unknown = {}) => {
  const mutateAsync = (variables: unknown) => {
    calls.push({ name, variables });
    return refused.has(name) ? Promise.reject(new ApiError(500, 'x')) : Promise.resolve(answer);
  };
  return {
    isPending: false,
    mutateAsync,
    mutate: (variables: unknown, on: { onSuccess?: (data: unknown) => void } = {}) => {
      void mutateAsync(variables).then(
        (data) => on.onSuccess?.(data),
        () => undefined,
      );
    },
  };
};
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useTakeTableOrder: () => mutation('takeOrder', { id: 'A106' }),
  useAddStaffRound: () => mutation('addRound', { id: 'A105', rounds: [] }),
  useFreeTable: () => mutation('free', { status: 'cleaning' }),
  useCleanTable: () => mutation('clean'),
  useCollectPayment: () => mutation('collect', { id: 'A105' }),
  useCollectTablePayment: () => mutation('collectTable', { orders: [] }),
  useMarkServed: () => mutation('serve'),
  useSetReservationStatus: () => mutation('reservation'),
}));
vi.mock('@/api/adminDashboard', async (original) => ({
  ...(await original<object>()),
  useBranchMenu: () => ({ sellable: menu }),
}));
const menu = testMenu();
let detail: AdminTableDetail;
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useTableDetail: () => ({ data: detail }),
}));
interface Toast {
  message: string;
  onAction?: () => void;
}
const toasts: Toast[] = [];
const showToast = (message: string, options: { onAction?: () => void } = {}) =>
  toasts.push({ message, ...options });
vi.mock('@/context/ToastContext', async (original) => ({
  ...(await original<object>()),
  useToast: () => ({ showToast }),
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

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['orders.take', 'payments.collect', 'service.respond'],
} as unknown as AdminBranch;
const show = (ui: React.ReactNode, as: AdminBranch = branch) =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={as} region={region} canSwitch={false}>
        {ui}
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );
const button = (name: string | RegExp) => screen.getByRole('button', { name });
/** By its label: quicker than by role over the whole menu. */
const dish = (name: string) => screen.getByLabelText(name);
const names = () => calls.map((c) => c.name);

const bill = (id: string, extra: Partial<Order> = {}) =>
  ({
    id,
    mode: 'dineIn',
    table: 5,
    customerName: 'Asha',
    placedAt: '2026-10-15T07:30:00Z',
    status: 'served',
    items: [],
    itemTotal: 500,
    total: 500,
    timeline: [],
    payment: { status: 'pending', method: 'counter', paid: 0, transactions: [] },
    ...extra,
  }) as unknown as Order;
const tableOf = (...orders: Order[]) =>
  ({ table: 5, due: 500 * orders.length, orders, requests: [] }) as unknown as AdminTableDetail;

beforeEach(() => {
  calls.length = 0;
  toasts.length = 0;
  refused.clear();
  detail = tableOf(bill('A105'));
});

describe('the order pad', () => {
  const onClose = vi.fn();
  beforeEach(() => onClose.mockClear());
  const open = async (target: Parameters<typeof OrderPad>[0]['target']) => {
    show(<OrderPad target={target} onClose={onClose} />);
    await screen.findByLabelText('Add Dahi Kebab');
  };

  it('sends from the menu: one tap a dish, one a size', async () => {
    await open({ kind: 'new', table: 5 });
    fireEvent.click(dish('Add Dahi Kebab'));
    fireEvent.click(dish('Add Half Chicken Dum Biryani'));
    fireEvent.click(dish('Add Half Chicken Dum Biryani'));
    fireEvent.click(button(/^Send to kitchen/));
    expect(calls[0]).toMatchObject({
      name: 'takeOrder',
      variables: {
        table: 5,
        body: {
          customerName: 'Table 5 guest',
          lines: [
            { dishSlug: 'dahi-kebab', quantity: 1 },
            { dishSlug: 'chicken-dum-biryani', variantId: 'half', quantity: 2 },
          ],
        },
      },
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('charges an add-on and keeps the search after it', async () => {
    await open({ kind: 'new', table: 5 });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'biryani' } });
    fireEvent.click(dish('Add-ons, leave-outs or a note for Chicken Dum Biryani'));
    // Quarter ₹249 and Burani raita ₹49.
    fireEvent.click(screen.getByRole('checkbox', { name: /Burani raita/ }));
    expect(button(/^Add to order/)).toHaveTextContent('298');
    fireEvent.click(button(/^Add to order/));
    expect(screen.getByRole('searchbox')).toHaveValue('biryani');
    expect(screen.getByText('1 added')).toBeInTheDocument();
    fireEvent.click(button(/^Send to kitchen/));
    expect(calls[0]).toMatchObject({
      variables: { body: { lines: [{ variantId: 'quarter', addOnIds: ['raita'] }] } },
    });
  });

  it('asks before closing once dishes are picked, and closes at once with none', async () => {
    await open({ kind: 'new', table: 5 });
    fireEvent.click(dish('Add Dahi Kebab'));
    fireEvent.click(dish('Close'));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Close without sending?');
    fireEvent.click(button('Keep ordering'));
    expect(button(/^Send to kitchen/)).toBeEnabled();
    fireEvent.click(dish('Remove one Dahi Kebab'));
    fireEvent.click(dish('Close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('repeats the last round, naming what is not on the menu now', async () => {
    const item = (dishSlug: string, name: string, quantity: number) => ({
      dishSlug,
      name,
      quantity,
      unitPrice: 1,
    });
    const items = [item('dahi-kebab', 'Dahi Kebab', 2), item('gone', 'Old Special', 1)];
    await open({
      kind: 'add',
      table: 5,
      order: bill('A105', {
        rounds: [{ number: 1, status: 'served', items }] as unknown as Order['rounds'],
      }),
    });
    fireEvent.click(button('Same again · 2 items'));
    expect(screen.getByText('Not on the menu now, so left out: Old Special')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Same again/ })).toBeNull();
    fireEvent.click(button(/^Send to kitchen/));
    expect(calls[0]).toMatchObject({
      name: 'addRound',
      variables: { body: { lines: [{ dishSlug: 'dahi-kebab', quantity: 2 }] } },
    });
  });
});

/** The Seat button of a booking at `tables`, as the pages showing one have it. */
function SeatButton({ tables }: { tables: number[] }) {
  const { set, busy } = useReservationStatus();
  const booking = { id: 'R1001', table: tables[0], tables, guestName: 'Isha' } as Reservation;
  return (
    <button type="button" disabled={busy(booking)} onClick={() => set(booking, 'seated')}>
      Seat
    </button>
  );
}
const renderSeat = (tables: number[]) => show(<SeatButton tables={tables} />);

describe('freeing a paid table', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());
  const tap = async () => {
    const view = show(<FreeTableButton table={5} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Free Table 5' }));
    return view;
  };

  it('sends nothing until its Undo time is up, once, even with the page left', async () => {
    const view = await tap();
    fireEvent.click(button('Free Table 5'));
    expect(toasts.map((t) => t.message)).toEqual(['Freeing Table 5']);
    view.unmount();
    expect(calls).toEqual([]);
    await act(() => vi.advanceTimersByTimeAsync(FREE_UNDO_MS));
    expect(names()).toEqual(['free']);
    expect(toasts.at(-1)?.message).toMatch(/^Table 5 is freed/);
  });

  it('sends nothing at all after Undo', async () => {
    await tap();
    toasts[0]?.onAction?.();
    await act(() => vi.advanceTimersByTimeAsync(FREE_UNDO_MS * 2));
    expect(calls).toEqual([]);
    expect(toasts.at(-1)?.message).toBe('Table 5 stays as it was');
  });

  it('is freed first when the next party is seated there within the Undo time', async () => {
    await tap();
    const seated = renderSeat([5]);
    fireEvent.click(button('Seat'));
    await waitFor(() => expect(names()).toEqual(['free', 'reservation']));
    expect(calls[1]?.variables).toMatchObject({ id: 'R1001', body: { status: 'seated' } });
    // Sent already: Undo can't take it back, and it isn't sent again.
    toasts[0]?.onAction?.();
    await act(() => vi.advanceTimersByTimeAsync(FREE_UNDO_MS * 2));
    expect(names()).toEqual(['free', 'reservation']);
    expect(toasts.map((t) => t.message)).not.toContain('Table 5 stays as it was');
    seated.unmount();
  });

  it('is left its Undo time when a party is seated at another table', async () => {
    await tap();
    const seated = renderSeat([7]);
    fireEvent.click(button('Seat'));
    await waitFor(() => expect(names()).toEqual(['reservation']));
    toasts[0]?.onAction?.();
    await act(() => vi.advanceTimersByTimeAsync(FREE_UNDO_MS * 2));
    expect(names()).toEqual(['reservation']);
    seated.unmount();
  });
});

describe('collecting', () => {
  const onPaid = vi.fn();
  beforeEach(() => onPaid.mockClear());
  const collectTable = async (thenFree: boolean) => {
    show(
      <TableCollectDialog
        detail={detail}
        onPaid={onPaid}
        thenFree={thenFree}
        onClose={() => undefined}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /^Collect ₹/ }));
    await waitFor(() => expect(toasts).toHaveLength(1));
  };

  it('frees the table only once it is paid', async () => {
    await collectTable(true);
    expect(names()).toEqual(['collectTable', 'free']);
    expect(toasts[0]?.message).toBe('Table 5 paid and freed');
  });

  it('frees nothing and marks nothing done when the payment is refused', async () => {
    refused.add('collectTable');
    await collectTable(true);
    expect(names()).toEqual(['collectTable']);
    expect(onPaid).not.toHaveBeenCalled();
  });

  it('says it is paid when only the freeing failed', async () => {
    refused.add('free');
    await collectTable(true);
    expect(toasts[0]?.message).toMatch(/^Table 5 is paid, but it couldn't be freed/);
  });

  it('is offered on a bill request, except one guest’s own at a table with several bills', async () => {
    const view = show(<BillActions table={5} scope="mine" onPaid={onPaid} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Collect ₹500 at Table 5' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^Collect ₹/ }));
    await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
    view.unmount();

    detail = tableOf(bill('A105'), bill('A106'));
    const mine = show(<BillActions table={5} scope="mine" onPaid={onPaid} />);
    await waitFor(() => expect(mine.container.querySelector('button')).toBeNull());
    mine.unmount();
    show(<BillActions table={5} scope="table" onPaid={onPaid} />);
    expect(
      await screen.findByRole('button', { name: 'Collect ₹1,000 at Table 5' }),
    ).toBeInTheDocument();
  });

  it('leaves the request to others when the cashier may not answer requests', async () => {
    const cashier = { ...branch, permissions: ['orders.view', 'payments.collect'] } as AdminBranch;
    show(<BillActions table={5} scope="table" onPaid={onPaid} />, cashier);
    fireEvent.click(await screen.findByRole('button', { name: 'Collect ₹500 at Table 5' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^Collect ₹/ }));
    await waitFor(() => expect(toasts.map((t) => t.message)).toEqual(['Table 5 paid']));
    expect(onPaid).not.toHaveBeenCalled();
  });

  it('hands a ready takeaway over once it is paid, and not when it is refused', async () => {
    const takeaway = bill('A105', { mode: 'takeaway', status: 'ready', table: undefined });
    const open = async () => {
      const view = show(
        <OrderDetailDialog order={takeaway} initialView="collect" onClose={() => undefined} />,
      );
      fireEvent.click(await screen.findByRole('button', { name: /^Collect ₹500 and hand over$/ }));
      await waitFor(() => expect(toasts).toHaveLength(1));
      return view;
    };
    refused.add('collect');
    const view = await open();
    expect(names()).toEqual(['collect']);
    view.unmount();

    refused.clear();
    calls.length = 0;
    toasts.length = 0;
    await open();
    expect(names()).toEqual(['collect', 'serve']);
    expect(toasts[0]?.message).toBe('Order A105 paid and handed over');
  });
});
