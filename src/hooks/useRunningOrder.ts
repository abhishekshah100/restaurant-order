'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState } from 'react';
import { ApiError, isApiError } from '@/api/client';
import { useBranch, useContent, useSessionOrders } from '@/api/hooks';
import { useAddRound } from '@/api/mutations';
import { useGuestSession } from '@/context/GuestSessionContext';
import { useToast } from '@/context/ToastContext';
import { orderLine } from '@/lib/cartLine';
import { openTab } from '@/lib/lifecycle';
import { orderUnanswered } from '@/lib/orderKey';
import { orderPath } from '@/lib/orders';
import type { PaymentMethodId } from '@/types/branch';
import type { Order } from '@/types/order';
import { useCart } from './useCart';
import { useOrderRejected } from './useOrderRejected';
import { useRequestFailed } from './useRequestFailed';

/**
 * The guest's running dine-in order in this session (GET /sessions/:id/orders): once they've
 * ordered at the table, the cart adds rounds to it instead of checking out again. Null when
 * there's none (or the guest isn't dining in, or, paying at the end of the meal, their bill is
 * paid: then it's a new order); undefined until their orders have been read.
 * Null too while a first order has no clear answer yet (lib/orderKey): a running order seen then
 * is that one, and sent as a round the same dishes would be made twice. "Place order" opens it.
 * Read only once the cart has a dish: it decides what the cart's button does, so a guest who
 * only browses never asks.
 */
export function useOpenTab(): Order | null | undefined {
  const session = useGuestSession();
  const { count } = useCart();
  const payAtEnd = useBranch().ordering.dineInPayment === 'endOfMeal';
  const dineIn = session?.mode === 'dineIn';
  const { data } = useSessionOrders(dineIn && count > 0 ? session.id : undefined);
  if (session && !dineIn) return null;
  if (!session || !data) return undefined;
  if (orderUnanswered(session.id)) return null;
  return openTab(data.orders, session.id, payAtEnd);
}

/** How a round is paid on a `perRound` branch: the method, and the succeeded payment for an online one. */
export interface RoundPayment {
  method: PaymentMethodId;
  paymentId?: string;
}

/**
 * "Add to my order": the cart goes to the kitchen as the tab's next round (POST
 * /orders/:id/rounds), then the cart empties and tracking opens. On `endOfMeal` branches it
 * goes on the bill; on `perRound` ones it's sent with how it was paid.
 */
export function useAddRoundAction(tab: Order | null | undefined) {
  const router = useRouter();
  const sessionId = useGuestSession()?.id;
  const { lines, kitchenNote, clear } = useCart();
  const { mutateAsync } = useAddRound();
  const { showToast } = useToast();
  const requestFailed = useRequestFailed();
  const rejected = useOrderRejected();
  const t = useContent('cart');
  const checkout = useContent('checkout');
  const inFlight = useRef(false);
  const [adding, setAdding] = useState(false);

  const addRound = useCallback(
    async (payment?: RoundPayment) => {
      if (!tab || !sessionId || lines.length === 0 || inFlight.current) return;
      inFlight.current = true;
      setAdding(true);
      try {
        const order = await mutateAsync({
          orderId: tab.id,
          sessionId,
          lines: lines.map(orderLine),
          kitchenNote,
          ...payment,
        });
        const round = order.rounds?.[order.rounds.length - 1]?.number ?? 1;
        clear();
        showToast(t('tab.added', { round }));
        router.push(orderPath(order.id, 'track'));
      } catch (error) {
        // The order was cancelled meanwhile: the cart checks out as a new order instead.
        if (isApiError(error, 'order_closed')) {
          showToast(t('tab.closed'), { tone: 'error' });
        } else if (isApiError(error, 'bill_paid')) {
          // Its bill was paid meanwhile: likewise, a new order with its own bill.
          showToast(t('tab.paid'));
        } else if (!(error instanceof ApiError) || error.isNetworkError) requestFailed();
        else if (!rejected(error)) {
          // Refused, with nothing the guest can fix here.
          showToast(checkout('payment.placeError'), { tone: 'error' });
        }
      } finally {
        inFlight.current = false;
        setAdding(false);
      }
    },
    [
      tab,
      sessionId,
      lines,
      kitchenNote,
      mutateAsync,
      clear,
      showToast,
      t,
      checkout,
      router,
      requestFailed,
      rejected,
    ],
  );

  return { addRound, adding };
}
