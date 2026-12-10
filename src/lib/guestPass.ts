import { isObject } from './isObject';
import { STORAGE_KEYS, readJSON, writeJSON } from './storage';

/*
 * Guests remembered on this device (restaurant-backend › ADR-072): after a guest confirms their
 * number with a code, the server's pass is kept here with their name and number, per
 * restaurant (one site serves many). A later order sends the pass instead of asking for a
 * code; "Not you?" forgets it. Nothing here is trusted by the server on its own: only the
 * signed pass confirms the number.
 */

export interface RememberedGuest {
  name: string;
  phone: string;
  pass: string;
}

type Remembered = Record<string, RememberedGuest>;

const isRememberedGuest = (v: unknown): v is RememberedGuest =>
  isObject(v) &&
  typeof v.name === 'string' &&
  typeof v.phone === 'string' &&
  typeof v.pass === 'string';

const isRemembered = (v: unknown): v is Remembered =>
  isObject(v) && Object.values(v).every(isRememberedGuest);

const all = (): Remembered => readJSON(STORAGE_KEYS.guestPass, isRemembered) ?? {};

// Screens showing the remembered guest hear of changes made here (and in other tabs).
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

/** For useSyncExternalStore: told when the remembered guests change. */
export function subscribeGuests(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** For useSyncExternalStore: the guest at this restaurant as text (stable while unchanged). */
export const guestSnapshot = (restaurantId: string): string => {
  const guest = all()[restaurantId];
  return guest ? JSON.stringify({ name: guest.name, phone: guest.phone }) : '';
};

/** The guest remembered at this restaurant on this device, if any. */
export const rememberedGuest = (restaurantId: string): RememberedGuest | null =>
  all()[restaurantId] ?? null;

/** Keeps the guest (a fresh pass replaces the old one). */
export function rememberGuest(restaurantId: string, guest: RememberedGuest): void {
  writeJSON(STORAGE_KEYS.guestPass, { ...all(), [restaurantId]: guest });
  changed();
}

/** Forgets the guest at this restaurant ("Not you?", or a pass the server refused). */
export function forgetGuest(restaurantId: string): void {
  const { [restaurantId]: _gone, ...rest } = all();
  writeJSON(STORAGE_KEYS.guestPass, rest);
  changed();
}
