'use client';

import { useContent } from '@/api/hooks';
import type { StaffPromoCode } from '@/types/promotion';
import { useAdminWorkspace } from '../../shell/AdminWorkspace';

/** The rules of a promo code, as the audit log keeps them (any of them can be missing there). */
export type PromoRulesView = Partial<Omit<StaffPromoCode, 'code' | 'uses' | 'takenOff' | 'used'>>;

/** A promo code's rules in words, for its card and the audit log. */
export function usePromoText() {
  const t = useContent('common');
  const { money, clock } = useAdminWorkspace();

  return {
    /** "20% off, up to ₹150", "₹50 off". */
    discount: ({ type, value = 0, maxDiscount }: PromoRulesView) => {
      const off =
        type === 'flat'
          ? t('adminSettings.promoCodes.off.flat', { amount: money.formatExact(value) })
          : t('adminSettings.promoCodes.off.percent', { value });
      return maxDiscount === undefined
        ? off
        : t('adminSettings.promoCodes.off.capped', { off, max: money.formatExact(maxDiscount) });
    },

    /** "Orders from ₹500", or "Any order". */
    minOrder: ({ minOrder = 0 }: PromoRulesView) =>
      minOrder > 0
        ? t('adminSettings.promoCodes.minOrder', { amount: money.formatExact(minOrder) })
        : t('adminSettings.promoCodes.anyOrder'),

    /** "1 Nov 2026 – 30 Nov 2026", "From 1 Nov 2026", "Until …", or nothing without dates. */
    dates: ({ startsOn, endsOn }: PromoRulesView) => {
      if (startsOn && endsOn) {
        return t('adminSettings.offers.dates', {
          from: clock.day(startsOn),
          to: clock.day(endsOn),
        });
      }
      if (startsOn) return t('adminSettings.offers.from', { date: clock.day(startsOn) });
      return endsOn ? t('adminSettings.offers.until', { date: clock.day(endsOn) }) : null;
    },

    /** "Once per guest", "3 times per guest", or nothing without that limit. */
    perGuest: ({ perGuestLimit }: PromoRulesView) =>
      perGuestLimit === undefined
        ? null
        : t.plural('adminSettings.promoCodes.perGuest', perGuestLimit),

    modes: ({ modes = [] }: PromoRulesView) => modes.map((m) => t(`modes.${m}`)).join(', '),
  };
}
