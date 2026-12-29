import {
  adminSession,
  dropLocked,
  lockAdmin,
  lockArrived,
  staffKey,
  unlockAdmin,
  type LockedStaff,
} from '@/lib/adminAuth';
import { isApiError } from './client';
import { staffApi as api } from './endpoints/staff';

/*
 * Locking this device's staff screen and opening it with a PIN (backend ADR-130). The device locks
 * at once, whatever the connection; the server is told as soon as it answers, and from then on
 * refuses everything from that sign-in. Not mutations: their errors would reach whoever is signed
 * in by then (api/queryClient).
 */

/** Locks on their way to the server, by token. */
const sending = new Map<string, Promise<void>>();

/** Tells the server of a lock; without an answer it stays pending, for `sendPendingLocks`. */
function sendLock({ session }: LockedStaff): Promise<void> {
  const { token } = session;
  const already = sending.get(token);
  if (already) return already;
  const sent = api
    .lockAdminSession(token)
    .then(
      () => lockArrived(token),
      (error: unknown) => {
        // The PIN was removed on another device: nothing would open it, so it's signed out.
        if (isApiError(error, 'pin_not_set')) return endLocked(session.admin, token);
        if (isApiError(error, 'unauthorized')) dropLocked(staffKey(session.admin));
      },
    )
    .finally(() => sending.delete(token));
  sending.set(token, sent);
  return sent;
}

/** Locks the screen for whoever is signed in, on the page they're on. */
export function lockStaff(branchName?: string): void {
  if (!adminSession()) return;
  const { pathname, search } = window.location;
  const person = lockAdmin({
    branchName,
    path: `${pathname}${search}`,
    at: Date.now(),
    pending: true,
  });
  if (person) void sendLock(person);
}

/** The locks the server hasn't answered yet, again. */
export function sendPendingLocks(people: readonly LockedStaff[]): void {
  for (const person of people) if (person.pending) void sendLock(person);
}

/**
 * Opens someone's sign-in with their PIN. A lock still on its way is waited for: arriving after,
 * it would lock them again. Throws the server's refusal (contracts/admin-sessions.ts);
 * `opening` runs once the PIN is right, before the pages see the sign-in.
 */
export async function unlockStaff(
  person: LockedStaff,
  pin: string,
  opening: () => void,
): Promise<void> {
  const { token } = person.session;
  await sending.get(token);
  const { expiresAt } = await api.unlockAdminSession(token, { pin });
  opening();
  unlockAdmin(person, expiresAt);
}

/** Signs someone locked here out of this device; never waits for the server, like Sign out. */
export function endLocked(admin: LockedStaff['session']['admin'], token: string): void {
  void api.endAdminSession(token).catch(() => undefined);
  dropLocked(staffKey(admin));
}
