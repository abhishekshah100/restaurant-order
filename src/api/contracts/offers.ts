import type { OrderMode } from '@/types/branch';
import type { AutoOffer, StaffPromoCode } from '@/types/promotion';

/* ---------- Settings › Offers ---------- */

/**
 * `GET /admin/branches/:branchId/offers` → `AutoOffer[]`: every automatic offer, paused ones
 * too, in list order (`branch.settings.manage`).
 *
 * `POST /admin/branches/:branchId/offers` (`OfferRequest` → 201 `AutoOffer`: its id comes from its
 * name), `PATCH …/offers/:offerId` (`OfferRequest` → `AutoOffer`, replaced in full) and
 * `DELETE …/offers/:offerId` (204). 400 invalid_request (a percent over 100, ends when it starts,
 * dates the wrong way round, no day, no way of ordering, nothing covered), 404 (no such offer),
 * 422 offer_scope_unknown (`unknown`: categories or dishes the branch's menu lacks).
 */
export interface OfferRequest {
  name: string;
  active: boolean;
  days: AutoOffer['days'];
  from: string;
  to: string;
  startsOn?: string;
  endsOn?: string;
  modes: OrderMode[];
  scope: { categories: string[]; dishes: string[] };
  type: AutoOffer['type'];
  value: number;
}

/**
 * `GET /admin/branches/:branchId/promo-codes` → `StaffPromoCode[]`: every promo code, paused and
 * hidden ones too, in list order (`branch.settings.manage`; 403 feature_disabled where the package
 * has no promo codes).
 *
 * `POST …/promo-codes` (`NewPromoRequest` → 201 `StaffPromoCode`; 409 promo_code_taken), `PATCH
 * …/promo-codes/:code` (`PromoRulesRequest` → `StaffPromoCode`: its rules replaced in full, its
 * name kept) and `DELETE …/promo-codes/:code` (204; 409 promo_code_used once an order has it:
 * pause it instead). 400 invalid_request: a percentage of 100 or more, an amount off without a
 * larger minimum order, dates the wrong way round, no way of ordering. Orders keep what the code
 * gave when they were placed (`Order.promoTerms`): nothing here changes a bill.
 */
export type PromoRulesRequest = Omit<StaffPromoCode, 'code' | 'uses' | 'takenOff' | 'used'>;
export type NewPromoRequest = PromoRulesRequest & { code: string };
