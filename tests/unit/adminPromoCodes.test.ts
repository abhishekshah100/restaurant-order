import { describe, expect, it } from 'vitest';
import {
  newPromoRequest,
  promoDraft,
  promoErrors,
  promoRules,
  promoStanding,
  toggledRules,
  typedCode,
  type PromoDraft,
} from '@/lib/adminPromoCodes';
import type { StaffPromoCode } from '@/types/promotion';

/* Settings › Offers › Promo codes: the form's checks, the request it sends, where a code stands. */

const KATHMANDU = 'Asia/Kathmandu';

const fest: StaffPromoCode = {
  code: 'FEST20',
  active: true,
  listed: false,
  type: 'percent',
  value: 20,
  minOrder: 500,
  maxDiscount: 150.5,
  modes: ['dineIn', 'delivery'],
  startsOn: '2026-11-01',
  endsOn: '2026-11-05',
  perGuestLimit: 2,
  totalLimit: 100,
  description: 'Tihar treat',
  uses: 12,
  takenOff: 1400,
  used: true,
};
const { code: _code, uses: _uses, takenOff: _takenOff, used: _used, ...festRules } = fest;

const draft = (over: Partial<PromoDraft> = {}): PromoDraft => ({
  ...promoDraft(undefined, ['dineIn', 'takeaway']),
  code: 'FEST20',
  value: '20',
  ...over,
});

describe('the promo code form', () => {
  it('starts a new code once per guest, shown in the cart, for how the branch takes orders', () => {
    const fresh = promoDraft(undefined, ['dineIn', 'takeaway']);
    expect(fresh).toMatchObject({
      perGuestLimit: '1',
      listed: true,
      active: true,
      modes: ['dineIn', 'takeaway'],
    });
    expect(promoErrors(fresh)).toEqual({ code: 'code', value: 'value' });
    expect(promoErrors(draft())).toEqual({});
    expect(newPromoRequest(draft({ perGuestLimit: '', minOrder: ' 1,000 ' }))).toEqual({
      code: 'FEST20',
      active: true,
      listed: true,
      type: 'percent',
      value: 20,
      minOrder: 1000,
      modes: ['dineIn', 'takeaway'],
    });
  });

  it('opens a code as it is, and sends it back unchanged', () => {
    const opened = promoDraft(fest, []);
    expect(promoErrors(opened)).toEqual({});
    expect(promoRules(opened)).toEqual(festRules);
    expect(toggledRules(fest)).toEqual({ ...festRules, active: false });
  });

  it('writes a code in capitals, without spaces', () => {
    expect(typedCode(' wel come10')).toBe('WELCOME10');
    expect(promoErrors(draft({ code: 'AB' })).code).toBe('code');
    expect(promoErrors(draft({ code: 'TEN-OFF' })).code).toBe('code');
  });

  it('never lets a code make an order free', () => {
    expect(promoErrors(draft({ value: '100' }))).toEqual({ value: 'percent' });
    expect(promoErrors(draft({ value: '99.5' }))).toEqual({});
    const flat = (minOrder: string) => promoErrors(draft({ type: 'flat', value: '200', minOrder }));
    expect(flat('')).toEqual({ minOrder: 'minOrderFlat' });
    expect(flat('200')).toEqual({ minOrder: 'minOrderFlat' });
    expect(flat('200.50')).toEqual({});
  });

  it('checks amounts, limits, days and ways of ordering', () => {
    expect(promoErrors(draft({ value: '0' })).value).toBe('value');
    expect(promoErrors(draft({ value: '1.234' })).value).toBe('value');
    expect(promoErrors(draft({ maxDiscount: '0' })).maxDiscount).toBe('amount');
    expect(promoErrors(draft({ minOrder: 'lots' })).minOrder).toBe('minOrder');
    expect(promoErrors(draft({ perGuestLimit: '0' })).perGuestLimit).toBe('count');
    expect(promoErrors(draft({ perGuestLimit: '101' })).perGuestLimit).toBe('count');
    expect(promoErrors(draft({ totalLimit: '2.5' })).totalLimit).toBe('count');
    expect(promoErrors(draft({ startsOn: '2026-11-02', endsOn: '2026-11-01' })).endsOn).toBe(
      'dates',
    );
    expect(promoErrors(draft({ modes: [] })).modes).toBe('modes');
  });

  it('drops the most a code takes off when it becomes an amount off', () => {
    const flat = draft({ type: 'flat', value: '50', minOrder: '300', maxDiscount: 'x' });
    expect(promoErrors(flat)).toEqual({});
    expect(promoRules(flat)).not.toHaveProperty('maxDiscount');
  });
});

describe('where a code stands', () => {
  const at = (time: string, over: Partial<StaffPromoCode> = {}) =>
    promoStanding({ ...fest, ...over }, new Date(time), KATHMANDU);

  it('follows its days in branch time, both included', () => {
    // Midnight in Kathmandu is 18:15 UTC.
    expect(at('2026-10-31T18:14:00Z')).toBe('upcoming');
    expect(at('2026-10-31T18:15:00Z')).toBe('live');
    expect(at('2026-11-05T18:14:00Z')).toBe('live');
    expect(at('2026-11-05T18:15:00Z')).toBe('ended');
  });

  it('says paused first, and used up once every use has gone', () => {
    expect(at('2026-11-02T06:00:00Z', { active: false, uses: 100 })).toBe('paused');
    expect(at('2026-11-02T06:00:00Z', { uses: 100 })).toBe('usedUp');
    expect(at('2026-11-02T06:00:00Z', { uses: 500, totalLimit: undefined })).toBe('live');
  });
});
