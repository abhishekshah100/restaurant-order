import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { ApiError } from '@/api/client';
import { MOCK_KEYS } from '@/api/mock/db';
import { useCart } from '@/hooks/useCart';
import { useFinishPlacedOrder, usePlaceOrderState } from '@/hooks/usePlaceOrder';
import { useAddRoundAction, useOpenTab } from '@/hooks/useRunningOrder';
import { defaultConfig } from '@/lib/cartLine';
import type { Dish } from '@/types/menu';
import { TestProviders, createTestServer, seedGuestSession, testMenu } from '../apiState';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn(), back: vi.fn() }),
  usePathname: () => '/checkout/payment/',
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <TestProviders>{children}</TestProviders>
);

/** What happens to the next order or round sent, once each (none: it goes through). */
type Send = (body: unknown) => Promise<unknown>;
const network = vi.hoisted(() => ({
  orders: [] as ((go: Send, body: unknown) => Promise<unknown>)[],
  rounds: [] as ((go: Send, body: unknown) => Promise<unknown>)[],
}));
vi.mock('@/api/endpoints/guests', async (original) => {
  const { guestsApi: api } = await original<typeof import('@/api/endpoints/guests')>();
  return {
    guestsApi: {
      ...api,
      placeOrder: (body: Parameters<typeof api.placeOrder>[0]) => {
        const next = network.orders.shift();
        return next ? next(api.placeOrder as Send, body) : api.placeOrder(body);
      },
      addRound: (id: string, body: Parameters<typeof api.addRound>[1]) => {
        const go: Send = () => api.addRound(id, body);
        const next = network.rounds.shift();
        return next ? next(go, body) : go(body);
      },
    },
  };
});

const toasts: string[] = [];
vi.mock('@/context/ToastContext', async (original) => ({
  ...(await original<typeof import('@/context/ToastContext')>()),
  useToast: () => ({ showToast: (message: string) => toasts.push(message) }),
}));

const storedOrders = () =>
  JSON.parse(window.localStorage.getItem(MOCK_KEYS.orders) ?? '[]') as { id: string }[];

/** A guest session whose number has been verified, as the checkout leaves it. */
async function verifiedGuest() {
  const { id: sessionId } = seedGuestSession();
  const server = createTestServer();
  const phone = '9876543210';
  await server({ method: 'POST', path: 'otp', body: { sessionId, phone } });
  await server({ method: 'POST', path: 'otp/verify', body: { sessionId, phone, code: '123456' } });
}

async function setup() {
  await verifiedGuest();
  const view = renderHook(() => ({ cart: useCart(), order: usePlaceOrderState() }), { wrapper });
  await waitFor(() => expect(view.result.current.cart.hydrated).toBe(true));
  return view;
}

// Orders are taken inside a branch's sessions (11:00-21:00 here): pin the clock to 1 PM in India,
// so the tests don't depend on the time they run.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-15T07:30:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('usePlaceOrder', () => {
  beforeEach(() => replace.mockClear());

  it('places one order on a double tap', async () => {
    const { result } = await setup();
    const kebab = testMenu().getDish('dahi-kebab') as Dish;
    act(() => result.current.cart.addItem(kebab, defaultConfig(kebab), 1, { toast: false }));
    act(() => {
      result.current.order.placeOrder('counter');
      result.current.order.placeOrder('counter');
    });
    act(() => result.current.order.placeOrder('counter'));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/order/confirmed/?id=A105'));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(storedOrders()).toHaveLength(1);
    expect(result.current.order.placing).toBe(true);
  });

  it('ignores an empty cart', async () => {
    const { result } = await setup();
    act(() => result.current.order.placeOrder('online'));
    expect(storedOrders()).toHaveLength(0);
    expect(replace).not.toHaveBeenCalled();
    expect(result.current.order.placing).toBe(false);
  });
});

describe('"Place order" pressed again after an answer that never came', () => {
  const FIRST_WENT = 'Your first order went through. Please check it and add anything missing.';
  const NO_ANSWER = "We couldn't reach the restaurant. Check your connection and try again.";
  const dish = (slug: string) => testMenu().getDish(slug) as Dish;

  beforeEach(() => {
    replace.mockClear();
    toasts.length = 0;
  });
  afterEach(() => {
    network.orders.length = 0;
    window.localStorage.clear();
  });

  const open = () =>
    renderHook(
      ({ placed }: { placed: string | null }) => {
        const tab = useOpenTab();
        useFinishPlacedOrder(placed);
        return {
          cart: useCart(),
          order: usePlaceOrderState(),
          tab,
          round: useAddRoundAction(tab),
        };
      },
      { wrapper, initialProps: { placed: null as string | null } },
    );
  type View = ReturnType<typeof open>;

  async function start(): Promise<View> {
    await verifiedGuest();
    const view = open();
    await waitFor(() => expect(view.result.current.cart.hydrated).toBe(true));
    add(view, 'dahi-kebab');
    return view;
  }
  const add = ({ result }: View, slug: string) =>
    act(() =>
      result.current.cart.addItem(dish(slug), defaultConfig(dish(slug)), 1, { toast: false }),
    );
  /** The server gets the order, its answer never arrives (the 15 seconds pass). */
  const loseAnswer = () =>
    network.orders.push(async (go, body) => {
      await go(body);
      throw new ApiError(0, 'orders');
    });
  const press = async ({ result }: View) => {
    await act(async () => {
      result.current.order.placeOrder('counter');
      await Promise.resolve();
    });
  };
  const opened = (id: string) =>
    waitFor(() => expect(replace).toHaveBeenLastCalledWith(`/order/confirmed/?id=${id}`));

  it('opens the same order, however often it fails first', async () => {
    const view = await start();
    for (let i = 0; i < 9; i += 1) {
      loseAnswer();
      await press(view);
      await waitFor(() => expect(toasts).toHaveLength(i + 1));
    }
    expect(new Set(toasts)).toEqual(new Set([NO_ANSWER]));
    await press(view);
    await opened('A105');
    expect(storedOrders()).toHaveLength(1);
    // The same cart: nothing more to say.
    expect(toasts).not.toContain(FIRST_WENT);
  });

  it('opens it after the page was reloaded', async () => {
    const view = await start();
    loseAnswer();
    await press(view);
    await waitFor(() => expect(toasts).toHaveLength(1));
    view.unmount();
    const again = open();
    await waitFor(() => expect(again.result.current.cart.lines).toHaveLength(1));
    await press(again);
    await opened('A105');
    expect(storedOrders()).toHaveLength(1);
  });

  it('opens it and says so when the cart changed meanwhile', async () => {
    const view = await start();
    loseAnswer();
    await press(view);
    await waitFor(() => expect(toasts).toHaveLength(1));
    add(view, 'garlic-naan');
    await press(view);
    await opened('A105');
    expect(storedOrders()).toHaveLength(1);
    expect(toasts).toContain(FIRST_WENT);
  });

  it('places the order when the first press never reached the server', async () => {
    const view = await start();
    network.orders.push(() => Promise.reject(new ApiError(0, 'orders')));
    await press(view);
    await waitFor(() => expect(toasts).toEqual([NO_ANSWER]));
    expect(storedOrders()).toHaveLength(0);
    add(view, 'garlic-naan');
    await press(view);
    await opened('A105');
    expect(storedOrders()).toHaveLength(1);
    expect(toasts).not.toContain(FIRST_WENT);
  });

  it('never offers the order found at the table as one to add the same dishes to', async () => {
    const view = await start();
    loseAnswer();
    await press(view);
    await waitFor(() => expect(toasts).toHaveLength(1));
    view.unmount();
    // The page read again: the server lists the order, still with the dishes in the cart.
    const again = open();
    await waitFor(() => expect(again.result.current.tab).toBeNull());
    await press(again);
    await opened('A105');
    expect(storedOrders()[0]).not.toHaveProperty('rounds.1');
  });

  it('places a second order after the first succeeded, and after the cart was emptied', async () => {
    const view = await start();
    await press(view);
    await opened('A105');
    // The confirmation page empties the cart.
    view.rerender({ placed: 'A105' });
    await waitFor(() => expect(view.result.current.cart.lines).toHaveLength(0));
    view.unmount();

    const next = open();
    await waitFor(() => expect(next.result.current.cart.hydrated).toBe(true));
    add(next, 'dahi-kebab');
    loseAnswer();
    await press(next);
    await waitFor(() => expect(storedOrders()).toHaveLength(2));
    act(() => next.result.current.cart.clear());
    add(next, 'dahi-kebab');
    await press(next);
    await opened('A107');
    expect(storedOrders()).toHaveLength(3);
  });

  it('a press the server refused leaves nothing to look for', async () => {
    const view = await start();
    const soldOut = { error: 'item_unavailable' as const, items: ['Dahi Kebab'] };
    network.orders.push(() => Promise.reject(new ApiError(422, 'orders', soldOut)));
    await press(view);
    await waitFor(() =>
      expect(toasts).toEqual(['Dahi Kebab just sold out. Take it out of your cart to order.']),
    );
    loseAnswer();
    add(view, 'garlic-naan');
    await press(view);
    await waitFor(() => expect(toasts).toHaveLength(2));
    await press(view);
    await opened('A105');
    expect(toasts).not.toContain(FIRST_WENT);
  });

  it('says so when unpaid orders are already open for the number, or too many came from here (ADR-102)', async () => {
    const view = await start();
    const refuse = (status: number, error: 'too_many_unpaid_orders' | 'rate_limited') =>
      network.orders.push(() => Promise.reject(new ApiError(status, 'orders', { error })));
    refuse(409, 'too_many_unpaid_orders');
    await press(view);
    refuse(429, 'rate_limited');
    await press(view);
    await waitFor(() =>
      expect(toasts).toEqual([
        'You already have orders waiting to be paid. Pay for one, or call the restaurant, before ordering again.',
        'Too many orders have come from this connection just now. Please try again later, or call the restaurant.',
      ]),
    );
    // The guest stays where they are, the cart as it was.
    expect(replace).not.toHaveBeenCalled();
    expect(view.result.current.cart.lines).toHaveLength(1);
  });
});

describe('a round the server refuses', () => {
  it('says why, not that the restaurant is out of reach', async () => {
    toasts.length = 0;
    await verifiedGuest();
    const view = renderHook(
      () => {
        const tab = useOpenTab();
        return { cart: useCart(), order: usePlaceOrderState(), tab, round: useAddRoundAction(tab) };
      },
      { wrapper },
    );
    await waitFor(() => expect(view.result.current.cart.hydrated).toBe(true));
    const kebab = testMenu().getDish('dahi-kebab') as Dish;
    act(() => view.result.current.cart.addItem(kebab, defaultConfig(kebab), 1, { toast: false }));
    act(() => view.result.current.order.placeOrder('counter'));
    await waitFor(() => expect(view.result.current.tab?.id).toBe('A105'));
    const refuse = (status: number, error: 'ordering_unavailable' | 'feature_disabled') =>
      network.rounds.push(() => Promise.reject(new ApiError(status, 'x', { error })));
    refuse(409, 'ordering_unavailable');
    await act(() => view.result.current.round.addRound());
    refuse(403, 'feature_disabled');
    await act(() => view.result.current.round.addRound());
    expect(toasts).toEqual([
      'The kitchen has just paused new orders. Your cart is saved — try again in a little while.',
      "Couldn't place the order on this device. Please ask a waiter.",
    ]);
  });
});

describe('"Add to my order" pressed again after an answer that never came', () => {
  const FIRST_WENT = 'Your first order went through. Please check it and add anything missing.';
  const NO_ANSWER = "We couldn't reach the restaurant. Check your connection and try again.";
  const dish = (slug: string) => testMenu().getDish(slug) as Dish;

  beforeEach(() => {
    replace.mockClear();
    toasts.length = 0;
  });
  afterEach(() => {
    network.rounds.length = 0;
    window.localStorage.clear();
  });

  const open = () =>
    renderHook(
      () => {
        const tab = useOpenTab();
        return { cart: useCart(), order: usePlaceOrderState(), tab, round: useAddRoundAction(tab) };
      },
      { wrapper },
    );
  type View = ReturnType<typeof open>;
  const add = ({ result }: View, slug: string) =>
    act(() =>
      result.current.cart.addItem(dish(slug), defaultConfig(dish(slug)), 1, { toast: false }),
    );
  const press = ({ result }: View) => act(() => result.current.round.addRound());
  /** The server gets the round, its answer never arrives. */
  const loseAnswer = () =>
    network.rounds.push(async (go, body) => {
      await go(body);
      throw new ApiError(0, 'orders/A105/rounds');
    });
  const rounds = () =>
    (storedOrders()[0] as unknown as { rounds?: { items: unknown[] }[] }).rounds ?? [];

  /** A guest whose first order is in, with one more dish in the cart. */
  async function start(): Promise<View> {
    await verifiedGuest();
    const view = open();
    await waitFor(() => expect(view.result.current.cart.hydrated).toBe(true));
    add(view, 'dahi-kebab');
    act(() => view.result.current.order.placeOrder('counter'));
    await waitFor(() => expect(view.result.current.tab?.id).toBe('A105'));
    act(() => view.result.current.cart.clear());
    add(view, 'garlic-naan');
    await waitFor(() => expect(view.result.current.tab?.id).toBe('A105'));
    return view;
  }

  it('adds one round, however often it fails first', async () => {
    const view = await start();
    for (let i = 0; i < 4; i += 1) {
      loseAnswer();
      await press(view);
    }
    expect(toasts).toEqual([NO_ANSWER, NO_ANSWER, NO_ANSWER, NO_ANSWER]);
    await press(view);
    expect(rounds()).toHaveLength(2);
    expect(view.result.current.cart.lines).toHaveLength(0);
    expect(toasts.at(-1)).toMatch(/2/);
    expect(toasts).not.toContain(FIRST_WENT);
  });

  it('adds one round after the page was reloaded, and says so when the cart changed', async () => {
    const view = await start();
    loseAnswer();
    await press(view);
    view.unmount();
    const again = open();
    await waitFor(() => expect(again.result.current.tab?.id).toBe('A105'));
    add(again, 'dahi-kebab');
    await press(again);
    expect(rounds()).toHaveLength(2);
    expect(rounds()[1]?.items).toHaveLength(1);
    expect(toasts.at(-1)).toBe(FIRST_WENT);
  });

  it('keeps to that order when its bill was paid meanwhile, so nothing is made twice', async () => {
    const view = await start();
    loseAnswer();
    await press(view);
    view.unmount();
    pay();
    const again = open();
    await waitFor(() => expect(again.result.current.tab?.id).toBe('A105'));
    await press(again);
    expect(rounds()).toHaveLength(2);
    expect(storedOrders()).toHaveLength(1);
    expect(again.result.current.cart.lines).toHaveLength(0);
  });

  it('goes on to a new order when the round never arrived and the bill was paid', async () => {
    const view = await start();
    network.rounds.push(() => Promise.reject(new ApiError(0, 'orders/A105/rounds')));
    await press(view);
    view.unmount();
    pay();
    const again = open();
    await waitFor(() => expect(again.result.current.tab?.id).toBe('A105'));
    await press(again);
    expect(rounds()).toHaveLength(1);
    await waitFor(() => expect(again.result.current.tab).toBeNull());
    expect(again.result.current.cart.lines).toHaveLength(1);
    act(() => again.result.current.order.placeOrder('counter'));
    await waitFor(() => expect(storedOrders()).toHaveLength(2));
  });

  it('adds a second round on purpose', async () => {
    const view = await start();
    await press(view);
    await waitFor(() => expect(rounds()).toHaveLength(2));
    add(view, 'garlic-naan');
    await waitFor(() => expect(view.result.current.tab?.id).toBe('A105'));
    await press(view);
    expect(rounds()).toHaveLength(3);
  });

  /** The bill paid at the counter. */
  function pay() {
    const [order] = JSON.parse(window.localStorage.getItem(MOCK_KEYS.orders) ?? '[]') as {
      total: number;
      payment: object;
    }[];
    const paid = { ...order, payment: { ...order?.payment, status: 'paid', paid: order?.total } };
    window.localStorage.setItem(MOCK_KEYS.orders, JSON.stringify([paid]));
  }
});
