import { ADMIN_KEYS } from '@/lib/adminAuth';
import { STORAGE_KEYS } from '@/lib/storage';
import { REQUEST_TIMEOUT_MS, backendBaseUrl } from './config';
import type { Answer, EarlyReads } from './earlyReads';

interface Setup {
  /** The backend's address, without a slash at the end. */
  base: string;
  timeoutMs: number;
  /** Where the device keeps the guest's session and last outlet, the staff's sign-in and branch. */
  keys: { session: string; lastOutlet: string; adminSession: string; adminBranch: string };
}

/**
 * Asks for what the page starts with, for the outlet the device knows (as api/branchScope ›
 * knownBranchId finds it): guest pages their outlet, its rules, offers and menu; the staff's
 * pages their branches and the chosen one's rules. Other pages, and a device that knows no
 * outlet, ask for nothing early.
 *
 * It runs on its own in the page's <head>, before any other script: only the browser's own
 * functions and `setup` exist in here.
 */
export function readEarly(setup: Setup): void {
  try {
    const { pathname, search } = window.location;
    const staff = /^\/admin\/(kitchen-)?dashboard(\/|$)/.test(pathname);
    if (!staff && /^\/(admin|platform|dev-setup|privacy|terms|styleguide)(\/|$)/.test(pathname)) {
      return;
    }
    const kept = (key: string) => JSON.parse(window.localStorage.getItem(key) ?? 'null') as unknown;
    const link = new URLSearchParams(search);

    let authorization = '';
    let branch: unknown;
    if (staff) {
      const session = kept(setup.keys.adminSession) as { token: string; expiresAt: number } | null;
      if (!session || !(session.expiresAt > Date.now())) return;
      authorization = `Bearer ${session.token}`;
      // Kept as it is, not as JSON.
      branch = window.localStorage.getItem(setup.keys.adminBranch);
    } else {
      const session = kept(setup.keys.session) as { branchId?: string } | null;
      branch = link.get('branch') || session?.branchId || kept(setup.keys.lastOutlet);
    }
    if (typeof branch !== 'string' || !/^[\w-]+$/.test(branch)) return;

    const reads: EarlyReads = {};
    const ask = (path: string, signIn = '') => {
      const url = `${setup.base}/${path}`;
      // Read to its end at once: the app may come for it after the time to give up.
      const read = async (): Promise<Answer> => {
        const response = await fetch(url, {
          cache: 'no-cache',
          headers: { Accept: 'application/json', ...(signIn && { Authorization: signIn }) },
          signal: AbortSignal.timeout(setup.timeoutMs),
        });
        const at = Date.now();
        const date = response.headers.get('date');
        return { status: response.status, text: await response.text(), date, at };
      };
      reads[`${signIn} ${url}`] = read().catch(() => null);
    };
    if (staff) ask('admin/branches', authorization);
    ask(`branches?of=${encodeURIComponent(branch)}`);
    ask(`branches/${branch}/config`);
    if (!staff) {
      ask(`branches/${branch}/promotions`);
      // The welcome and the start screen show no menu, but a table's QR code leads straight to it.
      if (link.has('table') || !/^\/(start\/?)?$/.test(pathname)) ask(`branches/${branch}/menu`);
    }
    window.oliveEarlyReads = reads;
  } catch {
    // Storage blocked or unreadable: the app asks for everything itself.
  }
}

/** The script for every page's <head> and the server it asks; null without a backend (the mock). */
export function earlyReadsScript(): { origin: string; script: string } | null {
  const base = backendBaseUrl();
  if (!base) return null;
  const setup: Setup = {
    base,
    timeoutMs: REQUEST_TIMEOUT_MS,
    keys: {
      session: STORAGE_KEYS.session,
      lastOutlet: STORAGE_KEYS.lastOutlet,
      adminSession: ADMIN_KEYS.session,
      adminBranch: ADMIN_KEYS.branch,
    },
  };
  return {
    origin: new URL(base).origin,
    script: `(${readEarly.toString()})(${JSON.stringify(setup)})`,
  };
}
