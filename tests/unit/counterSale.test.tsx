import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { hydrate, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import type { ApiErrorBody, CounterSaleRequest } from '@/api/contracts';
import { api } from '@/api/endpoints';
import { branchMenuQuery, branchPromotionsQuery } from '@/api/queries';
import { CounterSaleButton } from '@/components/admin/orderPad/CounterSaleButton';
import { AdminWorkspaceProvider } from '@/components/admin/shell/AdminWorkspace';
import { ToastProvider } from '@/context/ToastContext';
import { STORAGE_KEYS } from '@/lib/storage';
import type { AdminBranch } from '@/types/admin';
import type { MenuData } from '@/types/menu';
import type { Order } from '@/types/order';
import type { BranchPromotions } from '@/types/promotion';
import { createApiState, testBranch } from '../apiState';

/*
 * A sale at the counter (API ADR-132): picked on the order pad, paid before it's saved, then the
 * pad clears for the next customer. What's asked of the server, what staff are told, and nothing
 * lost or sold twice when an answer doesn't come.
 */

const backend = vi.hoisted(() => ({ on: true }));
vi.mock('@/api/backend', async (original) => ({
  ...(await original<object>()),
  isBackendEnabled: () => backend.on,
}));
const register = vi.hoisted(() => ({ data: undefined as unknown }));
vi.mock('@/api/hooks', async (original) => ({
  ...(await original<object>()),
  useCashRegister: () => register,
  useReservations: () => ({ data: undefined }),
}));
vi.mock('@/hooks/useAdminSession', async (original) => ({
  ...(await original<object>()),
  useAdminToken: () => 'token',
}));
const printed = vi.hoisted(() => ({ receipts: [] as unknown[], tickets: [] as unknown[] }));
vi.mock('@/components/admin/shell/ReceiptPrints', () => ({
  useReceiptAfterCollect: () => (orders: unknown[]) => ({
    actionLabel: 'Print receipt',
    onAction: () => printed.receipts.push(...orders),
  }),
}));
vi.mock('@/components/admin/shell/TicketPrints', () => ({
  useTicketPrints: () => ({
    print: (job: unknown) => printed.tickets.push(job),
    prepare: () => {},
  }),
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
// Nothing is read again during a test but what it sets itself.
vi.stubGlobal(
  'fetch',
  vi.fn(() => Promise.reject(new TypeError('offline'))),
);

const region = testBranch();
const AT = '2026-12-30T10:00:00.000Z';
const ALL = ['orders.take', 'payments.collect', 'service.respond'];

const paidWith = (amount: number): Order['payment'] => ({
  method: 'pickup',
  status: 'paid',
  paid: amount,
  transactions: [
    { id: 'p1', kind: 'payment', amount, channel: 'inPerson', method: 'cash', at: AT },
  ],
});
/** Dahi Kebab, ₹289 and 5% GST: ₹303. */
const paidOrder = (extra: Partial<Order> = {}): Order => ({
  id: 'UDY-104',
  token: 12,
  branchId: region.id,
  mode: 'takeaway',
  counter: true,
  customerName: 'Walk-in',
  placedBy: 'other',
  placedAt: AT,
  status: 'received',
  items: [],
  itemTotal: 289,
  total: 303,
  payment: paidWith(303),
  timeline: [],
  ...extra,
});
const unpaidOrder = () =>
  paidOrder({ payment: { method: 'pickup', status: 'unpaid', transactions: [] } });

type Sell = (token: string, branchId: string, body: CounterSaleRequest) => Promise<Order>;
const sell = vi.fn<Sell>();
vi.spyOn(api, 'takeCounterSale').mockImplementation(sell as never);
/** What was asked of the server, the last time (or the nth). */
const asked = (nth = sell.mock.calls.length) => sell.mock.calls[nth - 1]![2];
const refuse = (status: number, body?: ApiErrorBody) =>
  sell.mockRejectedValueOnce(new ApiError(status, 'orders/counter', body));

function open({
  permissions = ALL,
  features,
  promotions,
}: {
  permissions?: string[];
  features?: string[];
  promotions?: Partial<BranchPromotions>;
} = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  hydrate(client, createApiState());
  // Two dishes are enough (and quick to look through).
  client.setQueryData(branchMenuQuery(region.id).queryKey, (was) => ({
    ...was!,
    dishes: was!.dishes.filter((d) => ['dahi-kebab', 'hara-bhara-kebab'].includes(d.slug)),
  }));
  if (promotions) {
    client.setQueryData(branchPromotionsQuery(region.id).queryKey, (was) => ({
      ...was!,
      ...promotions,
    }));
  }
  const branch = {
    id: region.id,
    name: region.name,
    shortName: region.shortName,
    permissions,
    ...(features ? { features } : {}),
  } as unknown as AdminBranch;
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AdminWorkspaceProvider branch={branch} region={region} canSwitch={false}>
          <CounterSaleButton />
        </AdminWorkspaceProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return client;
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const payment = () => screen.findByRole('dialog', { name: 'Collect payment' });
const paymentGone = () =>
  waitFor(() => expect(screen.queryByRole('dialog', { name: 'Collect payment' })).toBeNull());

/** The pad open with one Dahi Kebab on it. */
async function start(options?: Parameters<typeof open>[0]) {
  const client = open(options);
  press('Counter sale');
  await screen.findByRole('dialog', { name: 'Counter sale' });
  press('Add Dahi Kebab');
  return client;
}
/** …and its payment open. */
async function pay(options?: Parameters<typeof open>[0]) {
  const client = await start(options);
  press(/^Take payment/);
  await payment();
  return client;
}

beforeEach(() => {
  window.localStorage.clear();
  backend.on = true;
  register.data = undefined;
  printed.receipts = [];
  printed.tickets = [];
  sell.mockReset();
  sell.mockResolvedValue(paidOrder());
});

describe('who has Counter sale', () => {
  it('needs orders and payments, takeaway in the package, and the backend', () => {
    const shown = () => screen.queryByRole('button', { name: 'Counter sale' }) !== null;
    const cases: [boolean, Parameters<typeof open>[0], boolean?][] = [
      [true, {}],
      [true, { features: ['takeaway'] }],
      [false, { permissions: ['orders.take', 'service.respond'] }],
      [false, { permissions: ['payments.collect', 'service.respond'] }],
      [false, { features: ['delivery'] }],
      [false, {}, false],
    ];
    for (const [expected, options, on = true] of cases) {
      backend.on = on;
      open(options);
      expect(shown(), JSON.stringify([options, on])).toBe(expected);
      cleanup();
    }
  });
});

describe('a sale', () => {
  it('is paid first and saved once, asks nothing, and clears for the next customer', async () => {
    await start();
    // Nothing is sent before the money is taken.
    expect(button(/^Take payment/)).toHaveTextContent('₹303');
    press(/^Take payment/);
    const window = await payment();
    expect(window).toHaveTextContent("It goes to the kitchen once it's paid.");
    expect(within(window).getByText('Dahi Kebab')).toBeInTheDocument();
    expect(sell).not.toHaveBeenCalled();
    press('Collect ₹303');

    expect(await screen.findByText(/₹303 paid/)).toHaveTextContent('Token 12 · ₹303 paid');
    await paymentGone();
    expect(sell).toHaveBeenCalledTimes(1);
    expect(sell).toHaveBeenCalledWith('token', region.id, {
      customerName: 'Walk-in',
      lines: [expect.objectContaining({ dishSlug: 'dahi-kebab', quantity: 1 })],
      idempotencyKey: expect.any(String) as string,
      payment: { method: 'cash', due: 303 },
    });
    // Empty again, still open.
    expect(button('Add Dahi Kebab')).toBeInTheDocument();
    expect(button(/^Take payment/)).toBeDisabled();
    // The next sale has its own key.
    press('Add Dahi Kebab');
    press(/^Take payment/);
    await payment();
    press('Collect ₹303');
    await waitFor(() => expect(sell).toHaveBeenCalledTimes(2));
    expect(asked(2).idempotencyKey).not.toBe(asked(1).idempotencyKey);
  });

  it('says the change to give back, and prints that receipt', async () => {
    await pay();
    fireEvent.change(screen.getByRole('textbox', { name: 'Cash received' }), {
      target: { value: '500' },
    });
    press('Collect ₹303');
    const strip = await screen.findByText(/₹303 paid/);
    expect(strip).toHaveTextContent('Token 12 · ₹303 paid · Change ₹197');
    press('Print receipt');
    expect(printed.receipts).toEqual([paidOrder()]);
  });

  it('has no change when the customer leaves it as a tip', async () => {
    await pay();
    fireEvent.change(screen.getByRole('textbox', { name: 'Cash received' }), {
      target: { value: '310' },
    });
    press('Keep ₹7 as tip');
    press('Collect ₹303');
    expect(await screen.findByText(/₹303 paid/)).not.toHaveTextContent('Change');
    expect(asked().payment).toEqual({ method: 'cash', tip: 7, due: 303 });
  });

  it('takes the name and the kitchen note typed, for that sale only', async () => {
    await start();
    press(/^Review order/);
    expect(screen.getByLabelText(/^Guest name/)).toHaveAttribute('placeholder', 'Walk-in');
    fireEvent.change(screen.getByLabelText(/^Guest name/), { target: { value: ' Sita ' } });
    fireEvent.change(screen.getByLabelText(/kitchen/i), { target: { value: 'No onion' } });
    press(/^Take payment/);
    await payment();
    press('Collect ₹303');
    await screen.findByText(/₹303 paid/);
    expect(asked()).toMatchObject({ customerName: 'Sita', kitchenNote: 'No onion' });
    press('Add Dahi Kebab');
    press(/^Review order/);
    expect(screen.getByLabelText(/^Guest name/)).toHaveValue('');
    expect(screen.getByLabelText(/kitchen/i)).toHaveValue('');
  });

  it('keeps the dishes when the payment is closed', async () => {
    await pay();
    fireEvent.click(within(await payment()).getByRole('button', { name: 'Close' }));
    await paymentGone();
    expect(sell).not.toHaveBeenCalled();
    expect(button(/^Take payment/)).toHaveTextContent('₹303');
  });

  it('prints the kitchen tickets on this device when it does that', async () => {
    window.localStorage.setItem(STORAGE_KEYS.padPrint, 'on');
    await pay();
    press('Collect ₹303');
    await screen.findByText(/₹303 paid/);
    expect(asked().printHere).toBe(true);
    expect(printed.tickets).toEqual([
      { kind: 'sent', order: paidOrder(), round: 1, printed: true },
    ]);
  });
});

describe('Kitchen makes it, or Give it now', () => {
  const served = () => paidOrder({ status: 'pickedUp' });

  it('starts with the kitchen, and remembers the choice on this device', async () => {
    window.localStorage.setItem(STORAGE_KEYS.padPrint, 'on');
    sell.mockResolvedValue(served());
    await start();
    expect(button('Kitchen makes it')).toHaveAttribute('aria-pressed', 'true');
    press('Give it now');
    expect(button('Give it now')).toHaveAttribute('aria-pressed', 'true');
    expect(window.localStorage.getItem(STORAGE_KEYS.counterGive)).toBe('on');
    press(/^Take payment/);
    expect(await payment()).toHaveTextContent('Nothing goes to the kitchen.');
    press('Collect ₹303');
    // Handed over: no token to call, nothing for the kitchen's printer.
    expect((await screen.findByText(/₹303 paid/)).textContent).toBe('₹303 paid');
    expect(asked()).toMatchObject({ giveNow: true });
    expect(asked()).not.toHaveProperty('printHere');
    expect(printed.tickets).toEqual([]);
    expect(button('Give it now')).toHaveAttribute('aria-pressed', 'true');
  });

  it('asks for no kitchen note when nothing goes there, and sends none typed before', async () => {
    await start();
    press(/^Review order/);
    fireEvent.change(screen.getByLabelText(/kitchen/i), { target: { value: 'No onion' } });
    press('Give it now');
    expect(screen.queryByLabelText(/note for the kitchen/i)).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    press(/^Take payment/);
    await payment();
    press('Collect ₹303');
    await waitFor(() => expect(sell).toHaveBeenCalled());
    expect(asked()).not.toHaveProperty('kitchenNote');
  });

  it('is the kitchen’s for staff who can’t hand over, whatever the device remembers', async () => {
    window.localStorage.setItem(STORAGE_KEYS.counterGive, 'on');
    await pay({ permissions: ['orders.take', 'payments.collect'] });
    expect(screen.queryByRole('button', { name: 'Give it now' })).toBeNull();
    press('Collect ₹303');
    await waitFor(() => expect(sell).toHaveBeenCalled());
    expect(asked()).not.toHaveProperty('giveNow');
  });
});

describe('saved unpaid', () => {
  it('goes to the kitchen without a payment, then opens the usual one', async () => {
    sell.mockResolvedValue(unpaidOrder());
    window.localStorage.setItem(STORAGE_KEYS.counterGive, 'on');
    await start();
    // Only once the order has been looked over.
    expect(screen.queryByRole('button', { name: 'Save unpaid' })).toBeNull();
    press(/^Review order/);
    press('Save unpaid');
    expect(await payment()).toHaveTextContent('Order #UDY-104 · Walk-in');
    expect(asked()).not.toHaveProperty('payment');
    // Not handed over before it's paid.
    expect(asked()).not.toHaveProperty('giveNow');
    expect(screen.getByText(/sent to the kitchen/)).toHaveTextContent(
      'Token 12 · Order UDY-104 sent to the kitchen',
    );
    expect(button(/^Take payment/)).toBeDisabled();
  });

  it('is how to give a discount or a business bill, said to those who can', async () => {
    const hint = /choose Save unpaid under Review order/;
    const said = async () => within(await payment()).queryByText(hint)?.textContent;
    await pay({ permissions: [...ALL, 'discounts.give'] });
    expect(await said()).toMatch(/^For a discount or a business bill, /);
    // Neither is offered on a sale that isn't an order yet; leaving part of it is.
    expect(screen.queryByRole('button', { name: 'Discount' })).toBeNull();
    expect(screen.queryByRole('button', { name: /business/i })).toBeNull();
    expect(button('Write off part of the bill')).toBeInTheDocument();
    cleanup();
    // Only what this person could use: a waiter gives no discounts, a package may have one of them.
    await pay();
    expect(await said()).toMatch(/^For a business bill, /);
    cleanup();
    await pay({ permissions: [...ALL, 'discounts.give'], features: ['takeaway', 'discounts'] });
    expect(await said()).toMatch(/^For a discount, /);
    cleanup();
    await pay({ features: ['takeaway'] });
    expect(await said()).toBeUndefined();
  });
});

describe('a sale that costs nothing', () => {
  it('is saved without a payment', async () => {
    const free = {
      id: 'free',
      name: 'On the house',
      active: true,
      days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
      from: '00:00',
      to: '23:59',
      scope: { categories: ['starters'] },
      type: 'percent',
      value: 100,
      labelKey: 'happyHour',
      modes: ['takeaway'],
    } as unknown as BranchPromotions['offers'][number];
    sell.mockResolvedValue(paidOrder({ total: 0 }));
    await start({ promotions: { offers: [free] } });
    press(/^Review order/);
    expect(screen.queryByRole('button', { name: 'Save unpaid' })).toBeNull();
    press('Finish · nothing to pay');
    expect(await screen.findByText(/Nothing to pay$/)).toHaveTextContent('Token 12');
    expect(asked()).not.toHaveProperty('payment');
  });
});

describe('when it doesn’t go through', () => {
  it('sends the same sale again after a lost answer', async () => {
    refuse(0);
    await pay();
    press('Collect ₹303');
    expect(await screen.findByText(/couldn't reach the restaurant/)).toBeInTheDocument();
    // Still there, as it was.
    expect(button('Collect ₹303')).toBeEnabled();
    press('Collect ₹303');
    await screen.findByText(/₹303 paid/);
    expect(asked(2)).toEqual(asked(1));
  });

  it('shows and sends the new amount when the bill changed meanwhile', async () => {
    refuse(409, { error: 'bill_changed', due: 320 });
    await pay();
    press('Collect ₹303');
    expect(await screen.findByRole('button', { name: 'Collect ₹320' })).toBeInTheDocument();
    expect(screen.getByText(/₹320 is due now/)).toBeInTheDocument();
    sell.mockResolvedValue(paidOrder({ total: 320, payment: paidWith(320) }));
    press('Collect ₹320');
    await paymentGone();
    expect(asked(2)).toMatchObject({
      payment: { due: 320 },
      idempotencyKey: asked(1).idempotencyKey,
    });
  });

  it('is the pad’s own amount again once the dishes change', async () => {
    refuse(409, { error: 'bill_changed', due: 320 });
    await pay();
    press('Collect ₹303');
    await screen.findByRole('button', { name: 'Collect ₹320' });
    fireEvent.click(within(await payment()).getByRole('button', { name: 'Close' }));
    await paymentGone();
    expect(button(/^Take payment/)).toHaveTextContent('₹320');
    press('Add one Dahi Kebab');
    // Two at ₹289 and GST.
    expect(button(/^Take payment/)).toHaveTextContent('₹607');
  });

  it('needs no payment when it turns out to cost nothing', async () => {
    refuse(409, { error: 'bill_changed', due: 0 });
    await pay();
    press('Collect ₹303');
    await paymentGone();
    expect(button('Finish · nothing to pay')).toBeEnabled();
  });

  it('names the dishes that can’t be sold, on the review', async () => {
    refuse(422, { error: 'item_unavailable', items: ['Dahi Kebab'] });
    await pay();
    press('Collect ₹303');
    await paymentGone();
    expect(await screen.findByText(/Can't send these as they are: Dahi Kebab/)).toBeInTheDocument();
    // On the review, with the sale still there to change.
    expect(button('Save unpaid')).toBeEnabled();
  });

  it('says which sale had been saved when an earlier try went through', async () => {
    refuse(0);
    refuse(409, { error: 'entry_changed', order: 'UDY-104', token: 12, amount: 303 });
    await pay();
    press('Collect ₹303');
    await screen.findByText(/couldn't reach the restaurant/);
    fireEvent.click(within(await payment()).getByRole('button', { name: 'Close' }));
    await paymentGone();
    press('Add one Dahi Kebab');
    press(/^Take payment/);
    await payment();
    press('Collect ₹607');
    const strip = await screen.findByText(/Already saved as order UDY-104/);
    expect(strip).toHaveTextContent('Token 12');
    expect(strip).toHaveTextContent('₹303 taken');
    expect(screen.queryByRole('button', { name: 'Print receipt' })).toBeNull();
    // What's on the pad was that sale: it starts again, with a key of its own.
    expect(button(/^Take payment/)).toBeDisabled();
    press('Add Dahi Kebab');
    press(/^Take payment/);
    await payment();
    press('Collect ₹303');
    await waitFor(() => expect(sell).toHaveBeenCalledTimes(3));
    expect(asked(2).idempotencyKey).toBe(asked(1).idempotencyKey);
    expect(asked(3).idempotencyKey).not.toBe(asked(1).idempotencyKey);
  });

  it('says so when that one is still to pay', async () => {
    refuse(409, { error: 'entry_changed', order: 'UDY-104', token: 12, amount: 0 });
    await pay();
    press('Collect ₹303');
    expect(await screen.findByText(/order UDY-104, not paid yet/)).toBeInTheDocument();
  });

  it('opens the usual payment when the sale was already saved unpaid', async () => {
    sell.mockResolvedValue(unpaidOrder());
    await pay();
    press('Collect ₹303');
    await waitFor(async () =>
      expect(await payment()).toHaveTextContent('Order #UDY-104 · Walk-in'),
    );
  });

  it('says what else went wrong, and stays open', async () => {
    const said: [number, ApiErrorBody, RegExp][] = [
      [409, { error: 'register_closed' }, /drawer is closed/],
      [403, { error: 'waive_limit', limit: 0, allowance: 10 } as never, /small change only/],
      [403, { error: 'forbidden' }, /don't have permission/],
    ];
    await pay();
    for (const [status, body, words] of said) {
      refuse(status, body);
      press('Collect ₹303');
      expect(await screen.findByText(words)).toBeInTheDocument();
      expect(button('Collect ₹303')).toBeEnabled();
    }
  });

  it('can’t be closed while it’s being saved', async () => {
    let answer: (order: Order) => void = () => {};
    sell.mockReturnValue(new Promise<Order>((resolve) => (answer = resolve)));
    await pay();
    press('Collect ₹303');
    await waitFor(() => expect(sell).toHaveBeenCalled());
    const window = await payment();
    fireEvent.click(within(window).getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await payment()).toBeInTheDocument();
    const pad = screen.getByRole('dialog', { name: 'Counter sale' });
    fireEvent.click(within(pad).getByRole('button', { name: 'Close' }));
    expect(screen.queryByText(/Close without sending/)).toBeNull();
    // A second tap isn't a second sale.
    fireEvent.click(within(window).getByRole('button', { name: /^Collect/ }));
    expect(sell).toHaveBeenCalledTimes(1);
    await act(async () => answer(paidOrder()));
    expect(await screen.findByText(/₹303 paid/)).toBeInTheDocument();
  });

  it('blocks cash while the drawer is closed', async () => {
    register.data = { current: null };
    await pay({ features: ['takeaway', 'cashRegister'] });
    expect(button('Collect ₹303')).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'UPI' }));
    expect(button('Collect ₹303')).toBeEnabled();
  });
});

describe('the menu changing while a sale is on the pad', () => {
  const change = (client: QueryClient, edit: (menu: MenuData) => MenuData) =>
    act(() => {
      client.setQueryData(branchMenuQuery(region.id).queryKey, (was) => edit(was!));
    });

  it('sells at the price now', async () => {
    const client = await start();
    change(client, (menu) => ({
      ...menu,
      dishes: menu.dishes.map((d) => (d.slug === 'dahi-kebab' ? { ...d, price: 300 } : d)),
    }));
    await waitFor(() => expect(button(/^Take payment/)).toHaveTextContent('₹315'));
    press(/^Take payment/);
    await payment();
    press('Collect ₹315');
    await waitFor(() => expect(sell).toHaveBeenCalled());
    expect(asked().payment).toEqual({ method: 'cash', due: 315 });
  });

  it('closes the payment when a dish on it goes, and says which', async () => {
    const client = await pay();
    fireEvent.click(within(await payment()).getByRole('button', { name: 'Close' }));
    await paymentGone();
    press('Add Hara Bhara Kebab');
    press(/^Take payment/);
    await payment();
    change(client, (menu) => ({
      ...menu,
      dishes: menu.dishes.filter((d) => d.slug !== 'dahi-kebab'),
    }));
    await paymentGone();
    expect(screen.getByText('Not on the menu now, so left out: Dahi Kebab')).toBeInTheDocument();
    // Hara Bhara Kebab alone: ₹259 and GST.
    expect(button(/^Take payment/)).toHaveTextContent('₹272');
  });
});
