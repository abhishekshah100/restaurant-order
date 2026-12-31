import type { useBranchMenu } from '@/api/adminDashboard';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { branchPromotionsQuery } from '@/api/queries';
import { useMinute } from '@/hooks/useOffers';
import { findZone, quoteDelivery } from '@/lib/fulfilment';
import {
  billedLines,
  dishDiscounts,
  keepOrderedPrices,
  keptDiscounts,
  type KeptRow,
} from '@/lib/keptPrices';
import { calculateBill, itemTotal } from '@/lib/pricing';
import { activeOffers, applyOffers, offerDiscounts } from '@/lib/promotions';
import type { CartLine } from '@/types/cart';
import type { OrderRound } from '@/types/order';
import type { AppliedOffer } from '@/types/promotion';
import { useAdminWorkspace } from '../shell/AdminWorkspace';
import type { PadTarget } from './padTarget';

type Menu = NonNullable<ReturnType<typeof useBranchMenu>['menu']>;

/**
 * What the pad's lines come to, as the server will bill them: the offers on now, a delivery's
 * fee, and for a round being changed the prices and discounts its dishes keep.
 */
export function usePadPricing({
  target,
  menu,
  mode,
  area,
}: {
  target: PadTarget;
  menu: Menu | undefined;
  mode: 'dineIn' | 'takeaway' | 'delivery';
  /** The delivery's area: it sets the fee and the minimum. */
  area: string;
}) {
  const { region } = useAdminWorkspace();
  // Happy hour: the server takes the dine-in offers on now off a waiter's order, so the pad
  // shows them too (offer price, menu price struck through, the discount on the bill).
  const promotions = useQuery(branchPromotionsQuery(region.id)).data;
  const minute = useMinute();
  const offers = useMemo(
    () =>
      promotions && minute !== null
        ? activeOffers(promotions.offers, new Date(minute), region.timezone, mode)
        : [],
    [promotions, minute, region.timezone, mode],
  );
  const zone = mode === 'delivery' ? findZone(region.modes.delivery.zones, area) : undefined;
  const quoteFor = (some: CartLine[]) =>
    zone ? quoteDelivery(zone, area, itemTotal(some)) : undefined;
  /** The discounts staff gave on the dishes of the round being changed. */
  const given = target.kind === 'edit' ? dishDiscounts(target.order, target.round.number) : [];
  /**
   * The lines' bill. Changing a round, what `was` on it keeps the price it was ordered at, and
   * the discounts given on its dishes.
   */
  const price = (some: CartLine[], was?: OrderRound['items']) => {
    const now: (CartLine & { offer?: AppliedOffer })[] = menu
      ? applyOffers(some, menu, offers)
      : some;
    const rows: KeptRow<(typeof now)[number]>[] = menu
      ? keepOrderedPrices(now, was ?? [], menu, given)
      : now.map((line) => ({ line, parts: [line], ordered: 0 }));
    const billed = billedLines(rows);
    const { minorUnit } = region.currency;
    const kept = keptDiscounts(rows, was ? given : [], minorUnit);
    const discounts = [...offerDiscounts(billed, minorUnit), ...kept.bill];
    const quote = quoteFor(billed);
    const delivery = quote
      ? { fee: quote.fee, taxable: region.modes.delivery.feeTaxable }
      : undefined;
    return { rows, kept, quote, bill: calculateBill(billed, region, delivery, discounts) };
  };
  return { offers, minute, price };
}
