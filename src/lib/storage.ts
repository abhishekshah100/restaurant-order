/**
 * Safe Web Storage access: never throws (private mode, blocked storage, SSR)
 * and validates parsed JSON with a guard before trusting it.
 */
export type StorageKind = 'local' | 'session';

function store(kind: StorageKind): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readJSON<T>(
  key: string,
  isValid: (value: unknown) => value is T,
  kind: StorageKind = 'local',
): T | null {
  try {
    const raw = store(kind)?.getItem(key);
    if (raw == null) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValid(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeJSON(key: string, value: unknown, kind: StorageKind = 'local'): void {
  try {
    store(kind)?.setItem(key, JSON.stringify(value));
  } catch {
    // Quota or privacy mode — the app keeps working in memory.
  }
}

export function removeKey(key: string, kind: StorageKind = 'local'): void {
  try {
    store(kind)?.removeItem(key);
  } catch {
    // ignore
  }
}

const PROBE = 'olive.probe';
const available: Partial<Record<StorageKind, boolean>> = {};

/** Whether the storage can be written at all (blocked in some privacy modes). Checked once. */
export function storageAvailable(kind: StorageKind = 'local'): boolean {
  if (typeof window === 'undefined') return false;
  if (available[kind] === undefined) {
    try {
      const s = store(kind);
      s?.setItem(PROBE, PROBE);
      s?.removeItem(PROBE);
      available[kind] = s !== null;
    } catch {
      available[kind] = false;
    }
  }
  return available[kind];
}

/** The app's own device state. The mock server's tables have their keys in api/mock/db. */
export const STORAGE_KEYS = {
  cart: 'olive.cart.v2',
  session: 'olive.session.v1',
  /** A session (QR scan or chosen outlet) still being opened (survives a reload meanwhile). */
  pendingScan: 'olive.pending-scan.v1',
  /**
   * The outlet this device last had a session at: once that session ends, the start screen
   * still shows its restaurant's outlets (one site serves every restaurant).
   */
  lastOutlet: 'olive.last-outlet.v1',
  checkout: 'olive.checkout.v1',
  justPlaced: 'olive.just-placed.v1',
  /** The checkout's key until its order is placed (lib/orderKey). */
  orderKey: 'olive.order-key.v1',
  /**
   * Guests remembered on this device, per restaurant: the name, the confirmed number and its
   * pass (lib/guestPass), so later orders ask for nothing.
   */
  guestPass: 'olive.guest-pass.v1',
  /** Delivery addresses remembered on this device, per branch. */
  addresses: 'olive.addresses.v1',
  statusPreview: 'olive.status-preview.v1',
  /** The kitchen screen's theme on this device: light or dark. */
  kitchenTheme: 'olive.kitchen-theme.v1',
  /** The kitchen screen's own settings on this device: sound, staying awake, text size… */
  kitchenPrefs: 'olive.kitchen-prefs.v1',
  /** The kitchen's taps waiting to reach the server (lib/kitchenOutbox): kept while offline. */
  kitchenOutbox: 'olive.kitchen-outbox.v1',
  /** Floor staff alerts on this device (sound and vibration): "on" or "off". */
  staffAlerts: 'olive.staff-alerts.v1',
  /** The order pad prints station tickets on this device when an order is sent: "on" or "off". */
  padPrint: 'olive.pad-print.v1',
  /** Counter sales are given at once on this device, not made by the kitchen: "on" or "off". */
  counterGive: 'olive.counter-give.v1',
  /** Home's setup checklist on this device, per branch: hidden, and table QR codes printed. */
  setupChecklist: 'olive.setup-checklist.v1',
  /** Expenses' offer of last month's costs on this device, per branch: the months it's hidden for. */
  expenseRepeats: 'olive.expense-repeats.v1',
  /** The phone tab bar each staff member chose on this device (by staff id). */
  phoneTabs: 'olive.phone-tabs.v1',
} as const;
