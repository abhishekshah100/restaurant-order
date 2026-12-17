import type { NewPromoRequest, PromoRulesRequest } from '@/api/contracts';
import type { OrderMode } from '@/types/branch';
import type { StaffPromoCode } from '@/types/promotion';
import { OFFER_MODES } from './adminOffers';
import { localWeekTime } from './promotions';

/*
 * Settings › Offers › Promo codes, pure: a code as the form edits it, what's wrong with it (the
 * server's rules: PromoRulesRequest in api/contracts), and where a code stands now.
 */

export const PROMO_CODE_MAX = 20;
export const PROMO_DESCRIPTION_MAX = 80;
const MAX_PER_GUEST = 100;
const MAX_TOTAL = 1_000_000;
const MAX_AMOUNT = 1_000_000;

/** The form: every field as typed ("" when there's no limit). */
export interface PromoDraft {
  code: string;
  active: boolean;
  listed: boolean;
  type: StaffPromoCode['type'];
  value: string;
  maxDiscount: string;
  minOrder: string;
  startsOn: string;
  endsOn: string;
  modes: OrderMode[];
  perGuestLimit: string;
  totalLimit: string;
  description: string;
}

/** A new code starts as a percentage, once per guest, for every way of ordering the branch has. */
export function promoDraft(
  promo: StaffPromoCode | undefined,
  modes: readonly OrderMode[],
): PromoDraft {
  const text = (n: number | undefined) => (n === undefined ? '' : String(n));
  if (!promo) {
    return {
      code: '',
      active: true,
      listed: true,
      type: 'percent',
      value: '',
      maxDiscount: '',
      minOrder: '',
      startsOn: '',
      endsOn: '',
      modes: [...modes],
      perGuestLimit: '1',
      totalLimit: '',
      description: '',
    };
  }
  return {
    code: promo.code,
    active: promo.active,
    listed: promo.listed,
    type: promo.type,
    value: String(promo.value),
    maxDiscount: text(promo.maxDiscount),
    minOrder: promo.minOrder > 0 ? String(promo.minOrder) : '',
    startsOn: promo.startsOn ?? '',
    endsOn: promo.endsOn ?? '',
    modes: [...promo.modes],
    perGuestLimit: text(promo.perGuestLimit),
    totalLimit: text(promo.totalLimit),
    description: promo.description ?? '',
  };
}

/** What's typed in the code box, as a code: capitals, no spaces. */
export const typedCode = (text: string) => text.toUpperCase().replace(/\s/g, '');

export type PromoField =
  | 'code'
  | 'value'
  | 'maxDiscount'
  | 'minOrder'
  | 'endsOn'
  | 'modes'
  | 'perGuestLimit'
  | 'totalLimit';
/** Content key (common › adminSettings.promoCodes.errors) of what's wrong. */
export type PromoFieldProblem =
  | 'code'
  | 'value'
  | 'percent'
  | 'amount'
  | 'minOrder'
  | 'minOrderFlat'
  | 'dates'
  | 'modes'
  | 'count';

/** An amount typed, with at most two decimals; null when it isn't one. */
function amountOf(text: string): number | null {
  const clean = text.replace(/[,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const value = Number(clean);
  return value <= MAX_AMOUNT ? value : null;
}

/** A limit typed: a whole number from 1; null when it isn't one. */
function countOf(text: string, max: number): number | null {
  const clean = text.replace(/[,\s]/g, '');
  const value = /^\d+$/.test(clean) ? Number(clean) : 0;
  return value >= 1 && value <= max ? value : null;
}

const typed = (text: string) => text.trim() !== '';

/** What's wrong, by field (the first problem of each). */
export function promoErrors(draft: PromoDraft): Partial<Record<PromoField, PromoFieldProblem>> {
  const errors: Partial<Record<PromoField, PromoFieldProblem>> = {};
  if (!/^[A-Z0-9]{3,20}$/.test(draft.code)) errors.code = 'code';

  const value = amountOf(draft.value);
  if (value === null || value === 0) errors.value = 'value';
  else if (draft.type === 'percent' && value >= 100) errors.value = 'percent';

  if (draft.type === 'percent' && typed(draft.maxDiscount) && !amountOf(draft.maxDiscount)) {
    errors.maxDiscount = 'amount';
  }

  const minOrder = typed(draft.minOrder) ? amountOf(draft.minOrder) : 0;
  if (minOrder === null) errors.minOrder = 'minOrder';
  // An amount off needs a larger order, so a bill never comes to nothing.
  else if (draft.type === 'flat' && value !== null && minOrder <= value) {
    errors.minOrder = 'minOrderFlat';
  }

  if (draft.startsOn && draft.endsOn && draft.endsOn < draft.startsOn) errors.endsOn = 'dates';
  if (draft.modes.length === 0) errors.modes = 'modes';
  if (typed(draft.perGuestLimit) && countOf(draft.perGuestLimit, MAX_PER_GUEST) === null) {
    errors.perGuestLimit = 'count';
  }
  if (typed(draft.totalLimit) && countOf(draft.totalLimit, MAX_TOTAL) === null) {
    errors.totalLimit = 'count';
  }
  return errors;
}

/** The request for a checked draft (a change leaves out the code itself). */
export function promoRules(draft: PromoDraft): PromoRulesRequest {
  const maxDiscount = draft.type === 'percent' ? amountOf(draft.maxDiscount) : null;
  const perGuestLimit = countOf(draft.perGuestLimit, MAX_PER_GUEST);
  const totalLimit = countOf(draft.totalLimit, MAX_TOTAL);
  const description = draft.description.trim();
  return {
    active: draft.active,
    listed: draft.listed,
    type: draft.type,
    value: amountOf(draft.value) ?? 0,
    minOrder: amountOf(draft.minOrder) ?? 0,
    ...(maxDiscount ? { maxDiscount } : {}),
    modes: OFFER_MODES.filter((m) => draft.modes.includes(m)),
    ...(draft.startsOn ? { startsOn: draft.startsOn } : {}),
    ...(draft.endsOn ? { endsOn: draft.endsOn } : {}),
    ...(perGuestLimit ? { perGuestLimit } : {}),
    ...(totalLimit ? { totalLimit } : {}),
    ...(description ? { description } : {}),
  };
}

export const newPromoRequest = (draft: PromoDraft): NewPromoRequest => ({
  code: draft.code,
  ...promoRules(draft),
});

/** A code paused or switched on, its other rules exactly as they are. */
export function toggledRules({
  code: _code,
  uses: _uses,
  takenOff: _takenOff,
  used: _used,
  ...rules
}: StaffPromoCode): PromoRulesRequest {
  return { ...rules, active: !rules.active };
}

/**
 * Where a code stands now (branch time): usable, paused, used as often as it can be, past its
 * last day or before its first.
 */
export type PromoStanding = 'live' | 'paused' | 'usedUp' | 'ended' | 'upcoming';

export function promoStanding(promo: StaffPromoCode, now: Date, timeZone: string): PromoStanding {
  if (!promo.active) return 'paused';
  const { date } = localWeekTime(now, timeZone);
  if (promo.endsOn && date > promo.endsOn) return 'ended';
  if (promo.totalLimit !== undefined && promo.uses >= promo.totalLimit) return 'usedUp';
  if (promo.startsOn && date < promo.startsOn) return 'upcoming';
  return 'live';
}
