import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ApiError } from '@/api/client';
import { CashMoveDialog } from '@/components/admin/cash/CashMoveDialog';
import { OrderPad } from '@/components/admin/orderPad/OrderPad';
import { CollectDialog } from '@/components/admin/payments/CollectDialog';
import { TableCollectDialog } from '@/components/admin/tables/TableCollectDialog';
import { RefundDialog } from '@/components/admin/payments/RefundDialog';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import type { MenuCatalog } from '@/lib/menu';
import type { AdminBranch, AdminTableDetail } from '@/types/admin';
import type { Order } from '@/types/order';
import { ApiTestProvider, testBranch, testMenu } from '../apiState';

/*
 * The staff's forms that add a round, take a payment, give a refund or record cash in or out:
 * pressed again after
 * a lost answer, the same form goes with the same id, so the server records it once. Opened
 * again, it's a new one. Sent again changed, it says what was recorded.
 */

interface Sent {
  body: { entryId?: string; idempotencyKey?: string; amount?: number; lines?: unknown[] };
}
interface Handlers {
  onSuccess: (data: unknown) => void;
  onError: (error: unknown) => void;
}
const sent: Sent[] = [];
/** How each press is answered, in order. */
const answers: ((handlers: Handlers) => void)[] = [];
const mutation = {
  isPending: false,
  mutate: (variables: Sent, handlers: Handlers) => {
    sent.push(variables);
    answers.shift()?.(handlers);
  },
  mutateAsync: (variables: Sent) =>
    new Promise((onSuccess, onError) => mutation.mutate(variables, { onSuccess, onError })),
};
vi.mock('@/api/mutations', async (original) => ({
  ...(await original<object>()),
  useMoveCash: () => mutation,
  useRefundOrder: () => mutation,
  useCollectPayment: () => mutation,
  useCollectTablePayment: () => mutation,
  useAddStaffRound: () => mutation,
  useTakeTableOrder: () => mutation,
}));
// One menu until a test changes it, as the real hook's (it keeps one per menu read).
const menus: { current?: MenuCatalog } = {};
vi.mock('@/api/adminDashboard', async (original) => ({
  ...(await original<object>()),
  useBranchMenu: () => ({ sellable: (menus.current ??= testMenu()) }),
}));
const toasts: string[] = [];
vi.mock('@/context/ToastContext', async (original) => ({
  ...(await original<object>()),
  useToast: () => ({ showToast: (message: string) => toasts.push(message) }),
}));

const lost = ({ onError }: Handlers) => onError(new ApiError(0, 'x'));
const differs = ({ onError }: Handlers) =>
  onError(new ApiError(409, 'x', { error: 'entry_changed', amount: 50 }));

const region = testBranch();
const branch = {
  id: region.id,
  name: region.name,
  shortName: region.shortName,
  permissions: ['cash.manage', 'refunds.give', 'orders.take'],
} as unknown as AdminBranch;
const show = (ui: React.ReactNode) =>
  render(
    <ApiTestProvider>
      <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
        {ui}
      </AdminWorkspaceProvider>
    </ApiTestProvider>,
  );
const UUID = /^[0-9a-f-]{36}$/;

const order = {
  id: 'A105',
  mode: 'dineIn',
  table: 4,
  customerName: 'Asha',
  placedAt: '2026-12-17T07:30:00Z',
  status: 'served',
  items: [],
  itemTotal: 500,
  total: 500,
  charges: [],
  timeline: [],
  payment: {
    status: 'paid',
    method: 'counter',
    paid: 500,
    transactions: [
      {
        id: 'A105-T1',
        kind: 'payment',
        amount: 500,
        channel: 'inPerson',
        method: 'cash',
        at: '2026-12-17T08:00:00Z',
      },
    ],
  },
} as unknown as Order;

// jsdom doesn't lay anything out: the dialog only watches its size for scroll hints.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

beforeEach(() => {
  sent.length = 0;
  answers.length = 0;
  toasts.length = 0;
  menus.current = undefined;
});

describe('cash paid in or out', () => {
  const open = async () => {
    const view = show(<CashMoveDialog kind="out" onClose={() => undefined} />);
    fireEvent.change(await screen.findByLabelText('How much?'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Bought supplies' }));
    return view;
  };
  const save = () => fireEvent.click(screen.getByRole('button', { name: /50/ }));

  it('keeps its id until the form is closed, and says what was recorded', async () => {
    const view = await open();
    answers.push(lost, differs);
    save();
    save();
    expect(sent[0]?.body.entryId).toMatch(UUID);
    expect(sent[1]?.body.entryId).toBe(sent[0]?.body.entryId);
    expect(toasts.at(-1)).toBe(
      'This entry was already saved, for ₹50. Close this and check the list.',
    );
    view.unmount();
    await open();
    save();
    expect(sent[2]?.body.entryId).not.toBe(sent[0]?.body.entryId);
  });
});

describe('a refund', () => {
  it('keeps its id until the form is closed, and says what was given back', async () => {
    const open = async () => {
      const view = show(<RefundDialog order={order} onClose={() => undefined} />);
      fireEvent.click(await screen.findByRole('radio', { name: 'Goodwill' }));
      return view;
    };
    const press = () => fireEvent.click(screen.getByRole('button', { name: /^Refund/ }));
    const view = await open();
    answers.push(lost, differs);
    press();
    press();
    expect(sent[0]?.body).toMatchObject({ amount: 500, entryId: expect.stringMatching(UUID) });
    expect(sent[1]?.body.entryId).toBe(sent[0]?.body.entryId);
    expect(toasts.at(-1)).toBe(
      'This refund was already saved, for ₹50. Close this and check the order.',
    );
    view.unmount();
    await open();
    press();
    expect(sent[2]?.body.entryId).not.toBe(sent[0]?.body.entryId);
  });
});

describe("a waiter's added round", () => {
  const open = async () => {
    show(<OrderPad target={{ kind: 'add', table: 4, order }} onClose={() => undefined} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add Garlic Naan' }));
    fireEvent.click(screen.getByRole('button', { name: /Review order/ }));
  };
  const press = () => fireEvent.click(screen.getByRole('button', { name: /Send to kitchen/ }));
  const added = ({ onSuccess }: Handlers) => onSuccess({ ...order, alreadyAdded: 2 });

  it('is sent again with the same key', async () => {
    await open();
    answers.push(lost, added);
    press();
    press();
    expect(sent[0]?.body.idempotencyKey).toMatch(UUID);
    expect(sent[1]?.body).toEqual(sent[0]?.body);
    expect(toasts.at(-1)).toBe('Added to order A105');
  });

  it('says so when dishes were changed after a first try that went through', async () => {
    await open();
    answers.push(lost, added);
    press();
    fireEvent.click(screen.getByRole('button', { name: /Increase|More|Add one/ }));
    press();
    expect(sent[1]?.body.idempotencyKey).toBe(sent[0]?.body.idempotencyKey);
    expect(toasts.at(-1)).toBe(
      'Your first items were already added to order A105. Check it and add anything missing.',
    );
  });

  it('names the dishes the server can’t take as sent, on the pad, to take off and send again', async () => {
    await open();
    answers.push(({ onError }) =>
      onError(new ApiError(422, 'x', { error: 'item_unavailable', items: ['Garlic Naan'] })),
    );
    press();
    expect(
      screen.getByText(
        "Can't send these as they are: Garlic Naan. They may be off the menu now, or their size or extras changed. Take them off or choose again, then send.",
      ),
    ).toHaveProperty('tagName', 'P');
    expect(toasts).toEqual([]);
    expect(screen.getByText('Add to order A105')).toBeTruthy();
  });

  // The whole pad is drawn several times: slow on a busy computer.
  it(
    'takes off, named, a dish taken off the menu meanwhile, and sends the rest',
    { timeout: 20_000 },
    async () => {
      await open();
      fireEvent.click(screen.getByRole('button', { name: /Add more dishes/ }));
      fireEvent.click(screen.getByRole('button', { name: 'Add Dahi Kebab' }));
      fireEvent.click(screen.getByRole('button', { name: /Review order/ }));
      // Refused, and the menu read again has no garlic naan.
      answers.push(({ onError }) => {
        const full = testMenu();
        menus.current = {
          ...full,
          getDish: (slug) => (slug === 'garlic-naan' ? undefined : full.getDish(slug)),
        };
        onError(new ApiError(422, 'x', { error: 'item_unavailable', items: ['Garlic Naan'] }));
      });
      press();
      expect(screen.getByText('No longer available, so it comes off: Garlic Naan')).toBeTruthy();
      expect(screen.queryByText(/Can't send these/)).toBeNull();
      expect(screen.queryByRole('group', { name: 'Quantity of Garlic Naan' })).toBeNull();
      answers.push(added);
      press();
      expect(sent[1]?.body.lines).toEqual([expect.objectContaining({ dishSlug: 'dahi-kebab' })]);
      expect(toasts.at(-1)).toBe('Added to order A105');
    },
  );

  it('becomes a new order for the same guest, dishes kept, when the bill was paid meanwhile', async () => {
    await open();
    answers.push(({ onError }) => onError(new ApiError(409, 'x', { error: 'bill_paid' })));
    press();
    // Said on the pad, above the dishes: a toast would cover Send.
    expect(
      screen.getByText(
        'Order A105 was paid while you were adding to it, so these dishes are kept as a new order for Asha. Check them and send.',
      ),
    ).toHaveProperty('tagName', 'P');
    expect(toasts).toEqual([]);
    expect(screen.getByText('New order · Table 4')).toBeTruthy();
    expect(screen.getByDisplayValue('Asha')).toBeTruthy();
    answers.push(({ onSuccess }) => onSuccess({ ...order, id: 'A106' }));
    press();
    expect(sent[1]).toMatchObject({
      table: 4,
      body: { customerName: 'Asha', lines: sent[0]?.body.lines },
    });
    expect(toasts.at(-1)).toContain('A106');
  });
});

describe('a payment', () => {
  const unpaid = {
    ...order,
    charges: undefined,
    payment: { status: 'unpaid', method: 'counter', paid: 0, transactions: [] },
  } as unknown as Order;

  it('keeps its id until the form is closed, and says what was taken', async () => {
    const open = () =>
      show(
        <CollectDialog
          target={{ kind: 'order', order: unpaid }}
          onClose={() => undefined}
          onPrint={() => undefined}
        />,
      );
    const press = async () =>
      fireEvent.click(await screen.findByRole('button', { name: /^Collect ₹/ }));
    const view = open();
    answers.push(lost, differs);
    await press();
    await press();
    expect(sent[0]?.body).toMatchObject({ method: 'cash', entryId: expect.stringMatching(UUID) });
    expect(sent[1]?.body.entryId).toBe(sent[0]?.body.entryId);
    await vi.waitFor(() =>
      expect(toasts.at(-1)).toBe(
        'This payment was already saved, for ₹50. Close this and check the bill.',
      ),
    );
    view.unmount();
    open();
    await press();
    expect(sent[2]?.body.entryId).not.toBe(sent[0]?.body.entryId);
  });

  it("a table's: with its bill kept on the form, though the table shows as paid meanwhile", async () => {
    const at = (orders: Order[]) =>
      ({ table: 4, orders, reservations: [], requests: [] }) as unknown as AdminTableDetail;
    let closed = 0;
    const form = (detail: AdminTableDetail) => (
      <ApiTestProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <TableCollectDialog detail={detail} onClose={() => (closed += 1)} />
        </AdminWorkspaceProvider>
      </ApiTestProvider>
    );
    const press = async () =>
      fireEvent.click(await screen.findByRole('button', { name: /^Collect ₹/ }));
    const view = render(form(at([unpaid])));
    answers.push(lost, ({ onSuccess }) => onSuccess({ orders: [order] }));
    await press();
    await vi.waitFor(() => expect(toasts).toHaveLength(1));
    // The payment did reach the server: the page reads the table again, with nothing due.
    view.rerender(form(at([order])));
    await press();
    expect(sent[0]?.body).toMatchObject({
      orders: ['A105'],
      due: 500,
      entryId: expect.stringMatching(UUID),
    });
    expect(sent[1]?.body).toEqual(sent[0]?.body);
    await vi.waitFor(() => expect(toasts.at(-1)).toBe('Table 4 paid'));
    expect(closed).toBe(1);
  });

  it('sends the amount it shows, and says so when the bill changed meanwhile (audit M3)', async () => {
    sent.length = 0;
    const changedBill = ({ onError }: Handlers) =>
      onError(new ApiError(409, 'x', { error: 'bill_changed', due: 640 }));
    const second = { ...unpaid, id: 'A106', total: 140 } as Order;
    let closed = 0;
    for (const target of [
      { kind: 'order' as const, order: unpaid },
      { kind: 'table' as const, table: 4, orders: [unpaid, second] },
    ]) {
      const view = show(
        <CollectDialog target={target} onClose={() => (closed += 1)} onPrint={() => undefined} />,
      );
      answers.push(changedBill);
      fireEvent.click(await screen.findByRole('button', { name: /^Collect ₹/ }));
      await vi.waitFor(() =>
        expect(toasts.at(-1)).toBe(
          'The bill changed while this was open. ₹640 is due now: check it and collect again.',
        ),
      );
      view.unmount();
    }
    expect(sent[0]?.body).toMatchObject({ method: 'cash', due: 500 });
    // A table: what all its orders shown owe, and which they are.
    expect(sent[1]?.body).toMatchObject({ due: 640, orders: ['A105', 'A106'] });
    // The form stays open on the new amount.
    expect(closed).toBe(0);
  });
});
