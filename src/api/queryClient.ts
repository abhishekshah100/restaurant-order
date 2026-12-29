import {
  MutationCache,
  QueryCache,
  QueryClient,
  isServer,
  notifyManager,
} from '@tanstack/react-query';
import { lockAdmin, signOutAdmin } from '@/lib/adminAuth';
import { guestSessionEnded } from '@/lib/guestSessionEnd';
import { ApiError, isApiError } from './client';

/**
 * Retry once when it may help: no answer came back (offline, timed out) or the server failed
 * (5xx). Never when the server said no (a 4xx such as an unknown order).
 */
const retryOnce = (failures: number, error: Error) =>
  failures < 1 && !(error instanceof ApiError && error.status >= 400 && error.status < 500);

/**
 * The staff session is over (expired, signed out elsewhere, or the account deactivated): forget
 * it here too, wherever the request came from. The admin pages' guard (AdminAccess) then sends
 * the user to sign in again.
 */
function endStaffSessionOn(error: Error) {
  if (isApiError(error, 'unauthorized')) signOutAdmin();
  // Locked, though this device didn't know (its lock arrived late): the PIN opens it.
  if (isApiError(error, 'session_locked')) {
    const { pathname, search } = window.location;
    lockAdmin({ path: `${pathname}${search}`, at: Date.now() });
  }
  // The guest's session ended (expired, or staff freed the table): a new visit starts.
  if (isApiError(error, 'session_not_found')) guestSessionEnded();
}

/** Shared defaults: data stays fresh for a minute, failed requests retry once. */
export function makeQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError: endStaffSessionOn }),
    mutationCache: new MutationCache({ onError: endStaffSessionOn }),
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        retry: retryOnce,
        refetchOnWindowFocus: false,
      },
    },
  });
}

let browserClient: QueryClient | undefined;

/**
 * A fresh client per server render; one client for the lifetime of the browser tab. In the
 * browser, cache updates reach components in a microtask rather than one setTimeout each: a
 * page with every dish subscribed makes thousands of them on load, and a fake clock in the
 * browser tests can leave them unrun (the page then never shows the answer).
 */
export function getQueryClient() {
  if (isServer) return makeQueryClient();
  if (!browserClient) notifyManager.setScheduler(queueMicrotask);
  browserClient ??= makeQueryClient();
  return browserClient;
}
