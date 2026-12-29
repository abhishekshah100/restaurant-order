'use client';

import { useMemo } from 'react';
import { useContent, useRegion } from '@/api/hooks';
import type { ContentMap } from '@/api/queries';
import type { Translator } from '@/api/translator';
import type { CartLineLabels } from '@/lib/cartLine';
import type { KeptNote, RowDiscount } from '@/lib/keptPrices';
import type { Money } from '@/lib/money';

/** The cart-line description words (lib/cartLine) from the cart content (cart › lineLabels), with the branch's prices. */
export function cartLineLabels(t: Translator<ContentMap['cart']>, money: Money): CartLineLabels {
  return {
    mediumSpicy: t('lineLabels.mediumSpicy'),
    removal: (name) => t('lineLabels.removal', { name }),
    versions: (count) => t('lineLabels.versions', { count }),
    meal: t('lineLabels.meal'),
    customised: t('lineLabels.customised'),
    addOns: (count) => t.plural('lineLabels.addOns', count),
    price: money.format,
  };
}

/** Why a dish on a round being changed isn't at today's price: "2 at ₹299, 1 at ₹399". */
export const keptWords = (note: KeptNote, t: Translator<ContentMap['cart']>, money: Money) =>
  note.kind === 'kept'
    ? t('line.kept', { price: money.formatExact(note.price), now: money.formatExact(note.now) })
    : note.parts
        .map(({ count, price }) => t('line.keptPart', { count, price: money.formatExact(price) }))
        .join(', ');

/** A discount staff gave on a dish: "50% discount", or "₹100 discount on 1" when not on all. */
export const discountWords = (
  { discount, count, amountMinor }: RowDiscount,
  quantity: number,
  t: Translator<ContentMap['cart']>,
  money: Money,
) => {
  const off =
    discount.percent !== undefined
      ? `${discount.percent}%`
      : money.formatExact(amountMinor / money.toMinor(1));
  return count < quantity ? t('line.discountOn', { off, count }) : t('line.discount', { off });
};

/** Cart-line description words for components: pass them to describeOptions & co. */
export function useCartLineLabels(): CartLineLabels {
  const t = useContent('cart');
  const { money } = useRegion();
  return useMemo(() => cartLineLabels(t, money), [t, money]);
}
