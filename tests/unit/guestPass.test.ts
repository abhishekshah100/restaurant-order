import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  forgetGuest,
  guestSnapshot,
  rememberGuest,
  rememberedGuest,
  subscribeGuests,
} from '@/lib/guestPass';

const asha = { name: 'Asha', phone: '9876543210', pass: 'g1.abc.def' };

describe('remembered guests (restaurant-backend › ADR-072)', () => {
  beforeEach(() => localStorage.clear());

  it('keeps one guest per restaurant', () => {
    rememberGuest('rest-a', asha);
    expect(rememberedGuest('rest-a')).toEqual(asha);
    expect(rememberedGuest('rest-b')).toBeNull();
    rememberGuest('rest-b', { ...asha, name: 'Meera' });
    expect(rememberedGuest('rest-a')?.name).toBe('Asha');
  });

  it("forgets only that restaurant's guest", () => {
    rememberGuest('rest-a', asha);
    rememberGuest('rest-b', asha);
    forgetGuest('rest-a');
    expect(rememberedGuest('rest-a')).toBeNull();
    expect(rememberedGuest('rest-b')).toEqual(asha);
  });

  it('gives a stable snapshot without the pass, and tells listeners of changes', () => {
    const listener = vi.fn();
    const stop = subscribeGuests(listener);
    expect(guestSnapshot('rest-a')).toBe('');
    rememberGuest('rest-a', asha);
    expect(listener).toHaveBeenCalledTimes(1);
    const snap = guestSnapshot('rest-a');
    expect(snap).toBe(guestSnapshot('rest-a'));
    expect(JSON.parse(snap)).toEqual({ name: 'Asha', phone: '9876543210' });
    forgetGuest('rest-a');
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    rememberGuest('rest-a', asha);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('ignores damaged storage', () => {
    localStorage.setItem('olive.guest-pass.v1', '{"rest-a":{"name":1}}');
    expect(rememberedGuest('rest-a')).toBeNull();
  });
});
