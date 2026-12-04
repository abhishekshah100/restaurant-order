'use client';

import { useRouter } from 'next/navigation';
import { useCallback } from 'react';
import { useContent, useMenu } from '@/api/hooks';
import { useToast } from '@/context/ToastContext';
import { lineKey } from '@/lib/cartLine';
import { reorderLines, type ReorderLine } from '@/lib/lifecycle';
import type { Order } from '@/types/order';
import { useCart, useCartActions } from './useCart';

/**
 * "Order again": the order's items go into the cart (same size, choices, add-ons, removals and
 * instructions) for the guest's current branch and mode, at today's menu prices, and the cart
 * opens. Dishes that can't be ordered now are skipped and named in a toast. A cart that was
 * holding an order being changed goes back to its own items first.
 *
 * Each dish is brought up to the quantity ordered, never added on: tapping it again leaves the
 * cart as it is, and a quantity the guest already raised in the cart stays.
 */
export function useOrderAgain() {
  const router = useRouter();
  const menu = useMenu();
  const { editing } = useCart();
  const { addItem, stopEditing } = useCartActions();
  const { showToast } = useToast();
  const t = useContent('orders');

  return useCallback(
    (order: Order) => {
      const { lines, skipped } = reorderLines(order.items, menu);
      if (lines.length === 0) {
        showToast(t('again.noneAvailable'), { tone: 'error' });
        return;
      }
      if (editing) stopEditing();
      for (const { dish, config, quantity } of sameLinesMerged(lines)) {
        addItem(dish, config, quantity, { toast: false, atLeast: true });
      }
      showToast(
        skipped.length > 0
          ? t('again.skipped', { names: skipped.join(', ') })
          : t('again.added', { id: order.id }),
        skipped.length > 0 ? { tone: 'info' } : undefined,
      );
      router.push('/cart/');
    },
    [menu, editing, stopEditing, addItem, showToast, t, router],
  );
}

/** The same dish, made the same way, ordered more than once (in two rounds): one line, summed. */
function sameLinesMerged(lines: readonly ReorderLine[]): ReorderLine[] {
  const merged = new Map<string, ReorderLine>();
  for (const line of lines) {
    const key = lineKey(line.config);
    const seen = merged.get(key);
    merged.set(key, seen ? { ...seen, quantity: seen.quantity + line.quantity } : line);
  }
  return [...merged.values()];
}
