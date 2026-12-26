import { describe, expect, it } from 'vitest';
import {
  ACTIVE_KEY,
  clearIdleSignOut,
  clearPlace,
  IDLE_LIMIT_MS,
  idleState,
  keepPlace,
  noteIdleSignOut,
  PLACE_KEPT_MS,
  placeOf,
  readLastActive,
  signedOutIdle,
  writeLastActive,
} from '@/lib/idleSignOut';

/* Signing out a staff screen nobody is using. */

const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
};

describe('idle sign-out', () => {
  const last = 1_000_000;

  it('stays signed in while used, warns in the last minute, then signs out', () => {
    expect(idleState(last + 5 * 60_000, last)).toEqual({ kind: 'active' });
    expect(idleState(last + IDLE_LIMIT_MS - 60_001, last)).toEqual({ kind: 'active' });
    expect(idleState(last + IDLE_LIMIT_MS - 60_000, last)).toEqual({
      kind: 'warning',
      secondsLeft: 60,
    });
    expect(idleState(last + IDLE_LIMIT_MS - 1_500, last)).toEqual({
      kind: 'warning',
      secondsLeft: 2,
    });
    expect(idleState(last + IDLE_LIMIT_MS, last)).toEqual({ kind: 'expired' });
    // Nothing written yet: counts as just used.
    expect(idleState(last, null)).toEqual({ kind: 'active' });
  });

  it('keeps the last use on the device and says why it signed out until the next sign-in', () => {
    const storage = memoryStorage();
    expect(readLastActive(storage)).toBeNull();
    writeLastActive(storage, last);
    expect(readLastActive(storage)).toBe(last);
    storage.setItem(ACTIVE_KEY, 'not a time');
    expect(readLastActive(storage)).toBeNull();

    expect(signedOutIdle(storage)).toBe(false);
    noteIdleSignOut(storage);
    expect(signedOutIdle(storage)).toBe(true);
    clearIdleSignOut(storage);
    expect(signedOutIdle(storage)).toBe(false);
    // Blocked storage never throws.
    expect(readLastActive(null)).toBeNull();
    expect(signedOutIdle(null)).toBe(false);
  });

  it('remembers the page for the same person and the same shift only', () => {
    const storage = memoryStorage();
    const place = {
      staff: 'staff-1',
      branch: 'ktm-thamel',
      path: '/admin/dashboard/tables/view/?table=5',
      at: last,
    };
    expect(placeOf(storage, 'staff-1', last)).toBeNull();
    keepPlace(storage, place);
    expect(placeOf(storage, 'staff-1', last + 60_000)).toEqual(place);
    expect(placeOf(storage, 'staff-2', last + 60_000)).toBeNull();
    expect(placeOf(storage, undefined, last + 60_000)).toBeNull();
    expect(placeOf(storage, 'staff-1', last + PLACE_KEPT_MS)).toBeNull();
    // The device's clock was put back since: not trusted.
    expect(placeOf(storage, 'staff-1', last - 1)).toBeNull();
    clearPlace(storage);
    expect(placeOf(storage, 'staff-1', last)).toBeNull();
    // Only ever a page of the staff app, whatever is stored.
    keepPlace(storage, { ...place, path: 'https://example.com/' });
    expect(placeOf(storage, 'staff-1', last)).toBeNull();
    expect(placeOf(null, 'staff-1', last)).toBeNull();
  });
});
