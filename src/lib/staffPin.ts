/*
 * The 4-digit PIN that opens a locked staff screen (backend ADR-130). The backend applies the
 * same rule (src/lib/pin.ts).
 */

export const PIN_LENGTH = 4;

export const isPin = (text: string): boolean => /^\d{4}$/.test(text);

/** The first anyone would try: one digit four times, or four in a row up or down (1234, 0987). */
export function isEasyPin(pin: string): boolean {
  const digits = Array.from(pin, Number);
  const steps = digits.slice(1).map((digit, i) => (digit - digits[i]! + 10) % 10);
  return [0, 1, 9].some((step) => steps.every((s) => s === step));
}

/* ---------- Offered once ---------- */

const OFFERED_KEY = 'olive.admin.pinOffered.v1';

const read = (storage: Pick<Storage, 'getItem'> | null): string[] => {
  try {
    const people: unknown = JSON.parse(storage?.getItem(OFFERED_KEY) ?? '[]');
    return Array.isArray(people) ? people.filter((p) => typeof p === 'string') : [];
  } catch {
    return [];
  }
};

/** Whether this person (staffKey) has answered the offer of a PIN on this device. */
export const pinOffered = (storage: Pick<Storage, 'getItem'> | null, staff: string): boolean =>
  read(storage).includes(staff);

/** They answered it: the sign-in page doesn't ask again. */
export function notePinOffered(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  staff: string,
): void {
  try {
    storage?.setItem(OFFERED_KEY, JSON.stringify([...new Set([...read(storage), staff])]));
  } catch {
    // Blocked storage: it's offered again at the next sign-in.
  }
}
