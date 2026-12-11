import { selectedAdminBranchId } from '@/lib/adminAuth';
import { isSavedSession } from '@/lib/session';
import { readJSON, STORAGE_KEYS } from '@/lib/storage';

/*
 * Which restaurant's branches this page reads (GET /branches?of=, audit Phase 4 fix 6): named by
 * a branch the device already knows, so a guest never receives other clients' outlets. Staff
 * pages: the branch chosen to work at. Guest pages: the one the link names (a table's QR code,
 * an ordering link), else the kept session's, else the outlet last visited.
 */

const isString = (v: unknown): v is string => typeof v === 'string';
const STAFF_PAGES = /^\/admin(\/|$)/;

/** A branch this page already knows, or null (a first visit without a link). */
export function knownBranchId(): string | null {
  if (typeof window === 'undefined') return null;
  if (STAFF_PAGES.test(window.location.pathname)) return selectedAdminBranchId();
  const named = new URLSearchParams(window.location.search).get('branch');
  if (named) return named;
  const session = readJSON(STORAGE_KEYS.session, isSavedSession);
  return session?.branchId ?? readJSON(STORAGE_KEYS.lastOutlet, isString);
}
