'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import { useBranch, useContent } from '@/api/hooks';
import { useCreateOrder } from '@/api/mutations';
import { useCheckout } from '@/context/CheckoutContext';
import { useGuestSession } from '@/context/GuestSessionContext';
import { useToast } from '@/context/ToastContext';
import { orderLine } from '@/lib/cartLine';
import { payLaterMethod } from '@/lib/fulfilment';
import { forgetOrderKey, orderRefused, startOrder } from '@/lib/orderKey';
import { orderPath } from '@/lib/orders';
import { STORAGE_KEYS, readJSON, removeKey, writeJSON } from '@/lib/storage';
import type { FulfilmentRequest } from '@/api/contracts';
import type { PaymentMethodId } from '@/types/branch';
import { useCart } from './useCart';
import { useFulfilmentRequest, useOrderBill } from './useFulfilment';
import { useOrderRejected } from './useOrderRejected';
import { useRequestFailed } from './useRequestFailed';

/** Long enough to read on the confirmation page it opens with. */
const ALREADY_PLACED_MS = 8000;

/**
 * Places the order from the current cart (POST /orders) and opens the confirmation. Only
 * called on success — a failed or cancelled payment never touches the cart. An online method
 * passes the succeeded payment's id.
 *
 * Calls are ignored while an order is being placed (a double tap places one order) and when
 * the cart is empty. `placing` stays true until the confirmation page takes over, so a submit
 * button can stay disabled.
 *
 * Pressed again after an answer that never came, it opens the order the first press placed
 * (lib/orderKey); if the cart or how it's fulfilled changed meanwhile, the guest is told to check
 * it.
 *
 * The cart and checkout session are cleared by the confirmation page (see
 * useFinishPlacedOrder); clearing here would trip the checkout guard's
 * "empty cart → /cart" redirect before navigation completes.
 */
export function usePlaceOrderState(): {
  /** `customerName`: the name just entered, before the checkout has saved it. */
  placeOrder: (method: PaymentMethodId, paymentId?: string, customerName?: string) => void;
  placing: boolean;
} {
  const router = useRouter();
  const sessionId = useGuestSession()?.id;
  const { lines, kitchenNote } = useCart();
  const { session } = useCheckout();
  const fulfilment = useFulfilmentRequest();
  const { promoCode } = useOrderBill();
  const { mutateAsync: createOrder } = useCreateOrder();
  const { showToast } = useToast();
  const rejected = useOrderRejected();
  const requestFailed = useRequestFailed();
  const t = useContent('checkout');
  const inFlight = useRef(false);
  const [placing, setPlacing] = useState(false);

  const place = useCallback(
    async (
      sessionId: string,
      fulfilment: FulfilmentRequest,
      method: PaymentMethodId,
      paymentId?: string,
      customerName?: string,
    ) => {
      const orderLines = lines.map(orderLine);
      const sent = JSON.stringify([orderLines, kitchenNote, fulfilment, method]);
      const { key, earlier } = startOrder(sessionId, sent);
      try {
        const order = await createOrder({
          sessionId,
          customerName: customerName ?? session.name,
          method,
          kitchenNote,
          lines: orderLines,
          fulfilment,
          ...(paymentId ? { paymentId } : {}),
          ...(promoCode ? { promoCode } : {}),
          idempotencyKey: key,
        });
        forgetOrderKey();
        if (order.alreadyPlaced && earlier !== undefined && earlier !== sent) {
          showToast(t('payment.alreadyPlaced'), { duration: ALREADY_PLACED_MS });
        }
        writeJSON(STORAGE_KEYS.justPlaced, order.id, 'session');
        router.replace(orderPath(order.id, 'confirmed'));
      } catch (error) {
        inFlight.current = false;
        setPlacing(false);
        // No clear answer (offline, too slow, the server failing): it may be placed.
        if (!(error instanceof ApiError) || error.isNetworkError) {
          requestFailed();
          return;
        }
        if (error.status < 500) orderRefused(sessionId, earlier);
        if (!rejected(error)) showToast(t('payment.placeError'), { tone: 'error' });
      }
    },
    [
      lines,
      session.name,
      kitchenNote,
      promoCode,
      createOrder,
      router,
      showToast,
      rejected,
      requestFailed,
      t,
    ],
  );

  const placeOrder = useCallback(
    (method: PaymentMethodId, paymentId?: string, customerName?: string) => {
      if (inFlight.current || lines.length === 0 || !sessionId || !fulfilment) return;
      inFlight.current = true;
      setPlacing(true);
      void place(sessionId, fulfilment, method, paymentId, customerName);
    },
    [lines.length, sessionId, fulfilment, place],
  );

  return useMemo(() => ({ placeOrder, placing }), [placeOrder, placing]);
}

const isString = (v: unknown): v is string => typeof v === 'string';

/** On the confirmation page: if this order was just placed here, empty the cart and checkout. */
export function useFinishPlacedOrder(orderId: string | null | undefined) {
  const { clear, hydrated } = useCart();
  const { reset } = useCheckout();
  useEffect(() => {
    if (!hydrated || !orderId) return;
    if (readJSON(STORAGE_KEYS.justPlaced, isString, 'session') !== orderId) return;
    removeKey(STORAGE_KEYS.justPlaced, 'session');
    clear();
    reset();
  }, [hydrated, orderId, clear, reset]);
}

/**
 * What follows a confirmed number: where the guest pays at the end of the meal (dine-in), the
 * order goes straight to the kitchen; otherwise on to the payment step.
 */
export function useAfterConfirmed(): {
  /** True when the next step is the kitchen, not the payment screen. */
  straightToKitchen: boolean;
  /** `name`: the guest's name as just entered. */
  next: (name: string) => void;
  placing: boolean;
} {
  const router = useRouter();
  const branch = useBranch();
  const { mode } = useOrderBill();
  const later = payLaterMethod(branch, mode);
  const { placeOrder, placing } = usePlaceOrderState();
  const next = useCallback(
    (name: string) =>
      later ? placeOrder(later, undefined, name) : router.push('/checkout/payment/'),
    [later, placeOrder, router],
  );
  return { straightToKitchen: later !== null, next, placing };
}
