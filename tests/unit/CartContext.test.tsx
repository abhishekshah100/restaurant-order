import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { HydrationBoundary, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { branchMenuQuery } from '@/api/queries';
import { CartProvider, useAddedFlash } from '@/context/CartContext';
import { GuestSessionProvider } from '@/context/GuestSessionContext';
import { ToastProvider } from '@/context/ToastContext';
import { useCart, useCartActions, useDishLines, useDishQuantity } from '@/hooks/useCart';
import { defaultConfig } from '@/lib/cartLine';
import { STORAGE_KEYS } from '@/lib/storage';
import type { Dish } from '@/types/menu';
import {
  ApiTestProvider,
  createApiState,
  seedGuestSession,
  testBranch,
  testMenu,
} from '../apiState';

/** The page the providers run on (null: none, as outside the app router). */
const nav = vi.hoisted(() => ({ pathname: null as string | null }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => nav.pathname,
}));

const menu = testMenu();
const kebab = menu.getDish('dahi-kebab') as Dish;
const paneer = menu.getDish('paneer-tikka') as Dish;

const wrapper = ({ children }: { children: ReactNode }) => (
  <ApiTestProvider>
    <GuestSessionProvider>
      <ToastProvider>
        <CartProvider>{children}</CartProvider>
      </ToastProvider>
    </GuestSessionProvider>
  </ApiTestProvider>
);

/** Clicks Undo on the current toast. */
function undo() {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Undo');
  expect(button).toBeDefined();
  act(() => button?.click());
}

describe('CartProvider', () => {
  it('drops malformed saved lines instead of crashing', () => {
    const { id: sessionId } = seedGuestSession();
    const good = {
      ...defaultConfig(kebab),
      key: 'x',
      quantity: 2,
      unitPrice: 1,
    };
    window.localStorage.setItem(
      STORAGE_KEYS.cart,
      JSON.stringify({
        sessionId,
        kitchenNote: '',
        lines: [{ ...good, options: null }, { ...good, quantity: 'lots' }, good],
      }),
    );
    const { result } = renderHook(() => useCart(), { wrapper });
    expect(result.current.hydrated).toBe(true);
    expect(result.current.lines).toHaveLength(1);
    expect(result.current.lines[0]).toMatchObject({ dishSlug: 'dahi-kebab', quantity: 2 });
    expect(result.current.lines[0]!.unitPrice).toBe(kebab.price);
  });

  it('says an add on the cart bar for a moment, or in a short toast without one', () => {
    vi.useFakeTimers();
    try {
      const alone = renderHook(() => useCart(), { wrapper });
      act(() => alone.result.current.addItem(kebab, defaultConfig(kebab)));
      expect(document.body.textContent).toContain('Dahi Kebab added');
      expect(document.querySelector('button')?.textContent).not.toBe('Undo');
      act(() => vi.advanceTimersByTime(2000));
      alone.unmount();

      const { result } = renderHook(() => ({ cart: useCart(), added: useAddedFlash() }), {
        wrapper,
      });
      act(() => result.current.cart.addItem(paneer, defaultConfig(paneer)));
      expect(result.current.added?.dish).toBe('Paneer Tikka');
      expect(document.body.textContent).not.toContain('Paneer Tikka added');
      act(() => vi.advanceTimersByTime(1500));
      expect(result.current.added).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads the latest cart on back-to-back actions', () => {
    const { result } = renderHook(() => useCart(), { wrapper });
    act(() => {
      result.current.addItem(kebab, defaultConfig(kebab));
      result.current.addItem(kebab, defaultConfig(kebab));
    });
    expect(result.current.lines[0]!.quantity).toBe(2);
    act(() => result.current.setQuantity(result.current.lines[0]!.key, 1));
    expect(result.current.lines[0]!.quantity).toBe(1);

    // Remove right after adding another dish: the removed line is restored intact.
    act(() => {
      result.current.addItem(paneer, defaultConfig(paneer), 1, { toast: false });
      result.current.removeLine(result.current.lines[0]!.key);
    });
    expect(result.current.lines.map((l) => l.dishSlug)).toEqual(['paneer-tikka']);
    undo();
    expect(result.current.lines.map((l) => l.dishSlug)).toEqual(['dahi-kebab', 'paneer-tikka']);
  });

  it('per-dish hooks only change when that dish changes', () => {
    let renders = 0;
    const { result } = renderHook(
      () => {
        renders++;
        return {
          actions: useCartActions(),
          lines: useDishLines('dahi-kebab'),
          quantity: useDishQuantity('dahi-kebab'),
        };
      },
      { wrapper },
    );
    const { actions } = result.current;
    act(() => actions.addItem(kebab, defaultConfig(kebab), 2, { toast: false }));
    expect(result.current.quantity).toBe(2);
    const lines = result.current.lines;
    const before = renders;

    act(() => actions.addItem(paneer, defaultConfig(paneer), 1, { toast: false }));
    act(() => actions.setKitchenNote('No ice'));
    expect(renders).toBe(before);
    expect(result.current.lines).toBe(lines);
    expect(result.current.actions).toBe(actions);

    act(() => actions.setQuantity(lines[0]!.key, 3));
    expect(result.current.quantity).toBe(3);
  });

  it('follows carts changed in another tab', () => {
    const { id: sessionId } = seedGuestSession();
    const { result } = renderHook(() => useCart(), { wrapper });
    const line = { ...defaultConfig(kebab), key: 'k', quantity: 4, unitPrice: 0 };
    window.localStorage.setItem(
      STORAGE_KEYS.cart,
      JSON.stringify({ sessionId, kitchenNote: '', lines: [line] }),
    );
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.cart }));
    });
    expect(result.current.count).toBe(4);
  });

  it('discards a cart saved by another guest session', () => {
    const { id: sessionId } = seedGuestSession();
    const line = { ...defaultConfig(kebab), key: 'k', quantity: 2, unitPrice: 0 };
    const otherCart = { sessionId: 'another-guest', kitchenNote: 'Hi', lines: [line] };
    window.localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(otherCart));
    const { result } = renderHook(() => useCart(), { wrapper });
    expect(result.current.hydrated).toBe(true);
    expect(result.current.lines).toEqual([]);
    expect(result.current.kitchenNote).toBe('');
    // The empty cart is saved for this session, replacing the other one.
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEYS.cart) ?? '')).toEqual({
      sessionId,
      kitchenNote: '',
      lines: [],
    });

    // The same happens when another tab saves a cart for another session.
    act(() => result.current.addItem(kebab, defaultConfig(kebab), 1, { toast: false }));
    window.localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(otherCart));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.cart }));
    });
    expect(result.current.count).toBe(0);
  });

  describe('the menu, which only a cart with dishes needs', () => {
    const menuKey = branchMenuQuery(testBranch().id).queryKey;
    /**
     * The app's providers over the cache a page starts with: the menus built in, out of date
     * (so a reader with a staleTime downloads them again).
     */
    function freshPage() {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const state = createApiState();
      const outdated = {
        ...state,
        queries: state.queries.map((q) =>
          q.queryKey[2] === 'menu' ? { ...q, state: { ...q.state, dataUpdatedAt: 0 } } : q,
        ),
      };
      const Wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
          <HydrationBoundary state={outdated}>
            <GuestSessionProvider>
              <ToastProvider>
                <CartProvider>{children}</CartProvider>
              </ToastProvider>
            </GuestSessionProvider>
          </HydrationBoundary>
        </QueryClientProvider>
      );
      return { client, Wrapper };
    }

    it('is not downloaded for an empty cart (a fresh scan)', async () => {
      // A scan lands on the welcome page, which doesn't show the menu (menu pages read it).
      nav.pathname = '/';
      try {
        seedGuestSession();
        const { client, Wrapper } = freshPage();
        const { result } = renderHook(() => useCart(), { wrapper: Wrapper });
        await waitFor(() => expect(result.current.hydrated).toBe(true));
        expect(client.getQueryState(menuKey)).toMatchObject({
          dataUpdatedAt: 0,
          fetchStatus: 'idle',
        });
      } finally {
        nav.pathname = null;
      }
    });

    it('is read again to re-price a saved cart with dishes', async () => {
      const { id: sessionId } = seedGuestSession();
      const line = { ...defaultConfig(kebab), key: 'k', quantity: 2, unitPrice: 0 };
      window.localStorage.setItem(
        STORAGE_KEYS.cart,
        JSON.stringify({ sessionId, kitchenNote: '', lines: [line] }),
      );
      const { client, Wrapper } = freshPage();
      const { result } = renderHook(() => useCart(), { wrapper: Wrapper });
      await waitFor(() => expect(result.current.hydrated).toBe(true));
      expect(result.current.lines[0]?.unitPrice).toBe(kebab.price);
      await waitFor(() => expect(client.getQueryState(menuKey)?.dataUpdatedAt).toBeGreaterThan(0), {
        timeout: 5000,
      });
    });
  });
});
