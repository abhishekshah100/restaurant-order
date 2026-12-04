import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useCart } from '@/hooks/useCart';
import { useOrderAgain } from '@/hooks/useOrderAgain';
import { defaultConfig } from '@/lib/cartLine';
import type { Dish } from '@/types/menu';
import type { Order, OrderItem } from '@/types/order';
import { TestProviders, seedGuestSession, testMenu } from '../apiState';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  usePathname: () => '/orders/',
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <TestProviders>{children}</TestProviders>
);

const kebab = testMenu().getDish('dahi-kebab') as Dish;
const paneer = testMenu().getDish('paneer-tikka') as Dish;

const item = (dish: Dish, quantity: number): OrderItem =>
  ({
    dishSlug: dish.slug,
    name: dish.name,
    quantity,
    config: defaultConfig(dish),
  }) as unknown as OrderItem;

/** A placed order: 2 kebabs (one in each of two rounds) and 1 paneer tikka. */
const order = {
  id: 'A101',
  items: [item(kebab, 1), item(paneer, 1), item(kebab, 1)],
} as unknown as Order;

async function setup() {
  seedGuestSession();
  const view = renderHook(() => ({ cart: useCart(), again: useOrderAgain() }), { wrapper });
  await waitFor(() => expect(view.result.current?.cart.hydrated).toBe(true));
  return view;
}

const quantities = (lines: readonly { dishSlug: string; quantity: number }[]) =>
  Object.fromEntries(lines.map((l) => [l.dishSlug, l.quantity]));

describe('useOrderAgain', () => {
  it('puts the order in the cart once, however many times it is tapped', async () => {
    const { result } = await setup();
    act(() => result.current.again(order));
    act(() => result.current.again(order));
    act(() => result.current.again(order));
    expect(quantities(result.current.cart.lines)).toEqual({
      [kebab.slug]: 2,
      [paneer.slug]: 1,
    });
  });

  it('keeps a quantity the guest raised in the cart', async () => {
    const { result } = await setup();
    act(() => result.current.again(order));
    const key = result.current.cart.lines.find((l) => l.dishSlug === paneer.slug)?.key ?? '';
    act(() => result.current.cart.setQuantity(key, 4));
    act(() => result.current.again(order));
    expect(quantities(result.current.cart.lines)).toEqual({
      [kebab.slug]: 2,
      [paneer.slug]: 4,
    });
  });
});
