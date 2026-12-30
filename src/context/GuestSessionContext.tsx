'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { ActiveBranchContext } from '@/api/activeBranch';
import type { UpdateSessionRequest } from '@/api/contracts';
import { useBranchDataLoaded, useBranchList, useRestaurant } from '@/api/hooks';
import { useStartSession, useUpdateSession } from '@/api/mutations';
import { isOrderMode } from '@/lib/fulfilment';
import { isBackendEnabled } from '@/api/backend';
import { ApiError, isApiError } from '@/api/client';
import { guestsApi as api } from '@/api/endpoints/guests';
import {
  fitsBranches,
  namesUnknownBranch,
  parseScan,
  refusedScan,
  resolveBranch,
  resolveScan,
  type ScanOutcome,
} from '@/lib/scan';
import { fromSaved, isLiveSession, isSavedSession } from '@/lib/session';
import { STORAGE_KEYS, readJSON, removeKey, writeJSON } from '@/lib/storage';
import { onGuestSessionEnded } from '@/lib/guestSessionEnd';
import type { BranchSummary, OrderMode } from '@/types/branch';
import type { GuestSession, SessionStart, StartChoice } from '@/types/session';

/**
 * Each guest gets their own session at a branch, so several people at one table can order
 * separately, and a session says how the guest orders (dine-in, takeaway or delivery). The
 * link is read on the client (lib/scan decides):
 *
 * - a table QR code (/?branch=ktm-thamel&table=12&qr=<token>) is dine-in at that table: it
 *   keeps a live saved session at the same branch and table, else starts a new one there;
 * - an ordering link (/?mode=takeaway, optionally &branch=) switches the saved session to that
 *   mode, or starts one at the named branch;
 * - otherwise the live saved session goes on; without one the guest chooses an outlet and a
 *   mode on the start screen (`useVisit().needsStart`).
 *
 * New sessions are opened by the server (POST /sessions) and changed with PATCH /sessions/:id
 * (another mode or delivery area keeps the session, and so the cart). While a session is being
 * opened its branch, table and mode are already shown, and the request is kept for the tab so
 * a reload meanwhile opens the same session. The session is saved on the device (localStorage)
 * and followed across tabs. The cart, checkout, service requests and "mine" on the bill are
 * scoped to its id, and the active branch (menu, prices, rules) is its branch.
 */

interface SessionState {
  /** The guest's session; null until it's been read or opened. */
  session: GuestSession | null;
  /** The session being opened (shown meanwhile). */
  opening: SessionStart | null;
  /** No session to go on with: the start screen, with what the link chose. */
  choosing: StartChoice | null;
}

const listeners = new Set<() => void>();
const EMPTY: SessionState = { session: null, opening: null, choosing: null };
let current: SessionState = EMPTY;

const sameSession = (a: GuestSession | null, b: GuestSession | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.id === b.id &&
    a.mode === b.mode &&
    a.table === b.table &&
    a.deliveryArea === b.deliveryArea);

function setState(next: SessionState) {
  if (
    sameSession(next.session, current.session) &&
    next.opening === current.opening &&
    next.choosing === current.choosing
  ) {
    return;
  }
  current = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => current;
const getServerSnapshot = () => EMPTY;

/** A session request saved while it was opening. */
function isSessionStart(v: unknown): v is SessionStart {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s.branchId === 'string' &&
    isOrderMode(s.mode) &&
    (s.mode === 'dineIn' ? typeof s.table === 'number' : s.table === undefined)
  );
}

/** The saved session (the in-memory one when storage is blocked) if it's live and still fits the branches. */
function liveSavedSession(
  now: number,
  branches: readonly BranchSummary[],
  defaultBranchId: string,
): GuestSession | null {
  const stored = readJSON(STORAGE_KEYS.session, isSavedSession);
  const saved = stored ? fromSaved(stored, defaultBranchId) : current.session;
  return saved && isLiveSession(saved, now) && fitsBranches(saved, branches) ? saved : null;
}

/**
 * What this page load leads to: the link's outcome, else a session that was still opening when
 * the tab reloaded, else the saved session (or the start screen).
 */
function loadOutcome(
  search: string,
  saved: GuestSession | null,
  branches: readonly BranchSummary[],
  defaultBranchId: string,
): ScanOutcome {
  const linked = parseScan(search, branches, defaultBranchId);
  if (linked) return atLastOutlet(resolveScan(saved, linked, branches, defaultBranchId), branches);
  const pending = readJSON(STORAGE_KEYS.pendingScan, isSessionStart, 'session');
  if (pending && branches.some((b) => b.id === pending.branchId)) return { start: pending };
  return atLastOutlet(resolveScan(saved, null, branches, defaultBranchId), branches);
}

const isString = (v: unknown): v is string => typeof v === 'string';

/** The outlet this device last had a session at, if any. */
const lastOutlet = (): string | null => readJSON(STORAGE_KEYS.lastOutlet, isString);

/**
 * The start screen with no outlet named: at the one this device last had a session at, while
 * the branches still list it, so it shows that restaurant's outlets. Without one there's no
 * restaurant to show (OutletGate asks for the table's QR code).
 */
function atLastOutlet(outcome: ScanOutcome, branches: readonly BranchSummary[]): ScanOutcome {
  if (!('choose' in outcome) || outcome.choose.branchId) return outcome;
  const last = lastOutlet();
  return last && branches.some((b) => b.id === last)
    ? { choose: { ...outcome.choose, branchId: last } }
    : outcome;
}

function saveSession(session: GuestSession) {
  writeJSON(STORAGE_KEYS.session, session);
  writeJSON(STORAGE_KEYS.lastOutlet, session.branchId);
  removeKey(STORAGE_KEYS.pendingScan, 'session');
  setState({ session, opening: null, choosing: null });
}

/** Whether a kept session is still live on the server (rejects session_not_found if not). */
const checkSession = (id: string) => api.session(id);

/** One session opening at a time (Strict Mode runs effects twice). */
let opening: { key: string; promise: Promise<GuestSession> } | null = null;

/** How the guest is ordering right now. */
export interface Visit {
  mode: OrderMode;
  /** Dine-in: the table. Null when ordering takeaway or delivery. */
  table: number | null;
  /** The table a QR code was scanned at in this session (so dine-in can be chosen), if any. */
  scannedTable: number | null;
  /** Delivery: the area the guest is ordering to, once chosen. */
  deliveryArea?: string;
  /** No session and no link to open one: the guest chooses on the start screen. */
  needsStart: boolean;
  /** What the link already chose for the start screen. */
  choice: StartChoice;
}

export interface VisitActions {
  /** Opens a new session (POST /sessions); resolves false if the server didn't answer. */
  start: (request: SessionStart) => Promise<boolean>;
  /** Changes the mode or delivery area of this session (PATCH /sessions/:id); keeps the cart. */
  update: (change: UpdateSessionRequest) => Promise<boolean>;
}

interface GuestSessionValue {
  session: GuestSession | null;
  table: number | null;
  visit: Visit;
  actions: VisitActions;
}

const GuestSessionContext = createContext<GuestSessionValue | null>(null);

export function GuestSessionProvider({ children }: { children: ReactNode }) {
  const { branches, live } = useBranchList();
  const { defaultBranchId } = useRestaurant();
  const { mutateAsync: startSession } = useStartSession();
  const { mutateAsync: patchSession } = useUpdateSession();
  // The prerendered HTML (and so the first client render) has no session yet.
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const open = useCallback(
    (request: SessionStart): Promise<GuestSession> => {
      const key = JSON.stringify(request);
      writeJSON(STORAGE_KEYS.pendingScan, request, 'session');
      setState({ session: null, opening: request, choosing: null });
      if (opening?.key !== key) opening = { key, promise: startSession(request) };
      const mine = opening;
      mine.promise.then(
        (session) => {
          if (opening !== mine) return;
          opening = null;
          saveSession(session);
        },
        (error: unknown) => {
          if (opening !== mine) return;
          opening = null;
          // Refused for good (a forged or edited table link, a table out of service): the start
          // screen says why. Otherwise the next page load tries again with the kept request.
          const refused = refusedScan(request, error instanceof ApiError ? error.code : undefined);
          if (refused) {
            removeKey(STORAGE_KEYS.pendingScan, 'session');
            setState({ session: null, opening: null, choosing: refused });
          }
        },
      );
      return mine.promise;
    },
    [startSession],
  );

  const update = useCallback(
    async (change: UpdateSessionRequest) => {
      const session = current.session;
      if (!session) return false;
      try {
        saveSession(await patchSession({ id: session.id, ...change }));
        return true;
      } catch {
        return false;
      }
    },
    [patchSession],
  );

  /**
   * The server says the session ended (it expired, or staff freed the table when the guests
   * left): it's let go here too, and the visit starts over — a new session from the table's QR
   * link (its checkout fresh: name and number asked again), or the start screen.
   */
  const restart = useCallback(() => {
    if (!current.session) return;
    removeKey(STORAGE_KEYS.session);
    const outcome = loadOutcome(window.location.search, null, branches, defaultBranchId);
    if ('start' in outcome) {
      void open(outcome.start).catch(() => undefined);
    } else {
      setState({
        session: null,
        opening: null,
        choosing: 'choose' in outcome ? outcome.choose : null,
      });
    }
  }, [branches, defaultBranchId, open]);
  // A request found the session gone: the current one is checked first, so an old request
  // still on its way after a restart can't drop the new session.
  const recheck = useCallback(() => {
    const id = current.session?.id;
    if (!id || !isBackendEnabled()) return;
    checkSession(id).catch((error: unknown) => {
      if (isApiError(error, 'session_not_found') && current.session?.id === id) restart();
    });
  }, [restart]);
  useEffect(() => onGuestSessionEnded(recheck), [recheck]);
  /** The kept session already checked in this visit. */
  const checkedId = useRef<string | null>(null);

  useEffect(() => {
    // A branch opened since this page was built (the session's, or the outlet last visited): the
    // visit waits for the server's list.
    const stored = readJSON(STORAGE_KEYS.session, isSavedSession);
    const storedBranch = stored ? fromSaved(stored, defaultBranchId).branchId : lastOutlet();
    if (!live && namesUnknownBranch(window.location.search, storedBranch, branches)) return;
    const saved = liveSavedSession(Date.now(), branches, defaultBranchId);
    const outcome = loadOutcome(window.location.search, saved, branches, defaultBranchId);
    if ('start' in outcome) {
      void open(outcome.start).catch(() => undefined);
      return;
    }
    // A session on its way (the guest's choice on the start screen) settles the visit itself:
    // this run (the branches refreshed meanwhile) mustn't drop it.
    if (opening) return;
    removeKey(STORAGE_KEYS.pendingScan, 'session');
    if ('choose' in outcome) {
      setState({ session: null, opening: null, choosing: outcome.choose });
    } else if ('change' in outcome) {
      setState({ session: outcome.change.session, opening: null, choosing: null });
      void update({ mode: outcome.change.mode });
    } else {
      setState({ session: outcome.keep, opening: null, choosing: null });
    }
    // A kept session may have ended on the server meanwhile (staff freed the table): checked
    // once, and a new visit starts if so. The mock keeps sessions on the device only.
    const kept =
      'change' in outcome ? outcome.change.session : 'keep' in outcome ? outcome.keep : null;
    if (kept) {
      writeJSON(STORAGE_KEYS.lastOutlet, kept.branchId);
      if (checkedId.current === kept.id) return;
      checkedId.current = kept.id;
      recheck();
    }
  }, [branches, live, defaultBranchId, open, recheck, update]);

  // Another tab opened or changed a session: this device now has that guest session.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEYS.session) return;
      const saved = liveSavedSession(Date.now(), branches, defaultBranchId);
      if (!saved) return;
      opening = null;
      setState({ session: saved, opening: null, choosing: null });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [branches, defaultBranchId]);

  const { session, opening: request, choosing } = state;
  const actions = useMemo<VisitActions>(
    () => ({
      start: (next) =>
        open(next).then(
          () => true,
          () => false,
        ),
      update,
    }),
    [open, update],
  );
  const value = useMemo<GuestSessionValue>(() => {
    const now = session ?? request;
    // The table is the one the server opened the session at (POST /sessions checks the QR
    // token), never the link's own number and never a made-up one. Until the session is read
    // (prerendered HTML, the first client render) or while a scan is being checked it's null,
    // so screens show a placeholder.
    const table = session?.table ?? null;
    const mode = now?.mode ?? 'dineIn';
    return {
      session,
      table,
      visit: {
        mode,
        table: mode === 'dineIn' ? table : null,
        scannedTable: table,
        deliveryArea:
          session?.deliveryArea ??
          (request?.mode === 'delivery' ? request.deliveryArea : undefined),
        needsStart: choosing !== null,
        choice: choosing ?? {},
      },
      actions,
    };
  }, [session, request, choosing, actions]);
  const pathname = usePathname() ?? '';
  const branchId = session?.branchId ?? request?.branchId ?? choosing?.branchId ?? null;
  // The guest's outlet, once the server's branch list has it (the list built into the page is
  // mock data). On the start screen without a session: the one the link names or this device
  // last visited (atLastOutlet); neither: no restaurant to show. Any other page without a
  // session is on its way to the start screen (StartRedirect) and waits. The style guide
  // stands on the default branch.
  const onStart = choosing !== null && worksWithoutSession(pathname);
  let outletId: string | null = null;
  if (live && (choosing === null || onStart)) {
    if (branchId !== null) outletId = branches.some((b) => b.id === branchId) ? branchId : null;
    else if (pathname.startsWith('/styleguide')) {
      outletId = resolveBranch(branches, defaultBranchId).id;
    }
  }
  const noRestaurant = live && onStart && outletId === null;
  const activeBranchId = useOutletId(outletId, pathname);
  return (
    <ActiveBranchContext.Provider value={activeBranchId}>
      <NoRestaurantContext.Provider value={noRestaurant}>
        <GuestSessionContext.Provider value={value}>{children}</GuestSessionContext.Provider>
      </NoRestaurantContext.Provider>
    </ActiveBranchContext.Provider>
  );
}

const NoRestaurantContext = createContext(false);

/**
 * No restaurant to show: a guest without a session, a link naming an outlet, or an earlier
 * visit on this device. One site serves every restaurant, so the start screen can't list
 * anyone's outlets; it asks for the table's QR code instead (OutletGate).
 */
export const useNoRestaurant = (): boolean => useContext(NoRestaurantContext);

/** Pages that never show the menu: the welcome (`/`) and the start screen. */
const PAGES_WITHOUT_MENU = /^\/(start\/?)?$/;

/** Pages that work without an ordering session (staff pages, the kitchen's included, are under /admin/). */
const OPEN_PATHS = ['/start', '/styleguide', '/admin/'];

/** Whether a page works without an ordering session: the welcome (`/`), the start screen… */
export const worksWithoutSession = (pathname: string): boolean =>
  pathname === '/' || OPEN_PATHS.some((p) => pathname.startsWith(p));

/**
 * The guest's outlet once its config, menu (on pages that show it) and promotions have been
 * read from the server in this visit; null until then, and the guest pages show a loader
 * (GuestProviders' OutletGate): never another outlet's dishes, nor the mock data the pages are
 * built with. Once shown, the outlet stays while a page that needs its menu reads it (that page
 * waits as it opens); another outlet (the guest switched) waits behind the loader again.
 */
function useOutletId(outletId: string | null, pathname: string): string | null {
  const loaded = useBranchDataLoaded(outletId, !PAGES_WITHOUT_MENU.test(pathname));
  const [shown, setShown] = useState<string | null>(null);
  if (loaded && shown !== outletId) setShown(outletId);
  return loaded || shown === outletId ? outletId : null;
}

function useGuestSessionContext(): GuestSessionValue {
  const ctx = useContext(GuestSessionContext);
  if (!ctx) throw new Error('useGuestSession must be used inside <GuestSessionProvider>');
  return ctx;
}

/** The current table, or null until the session (scanned link or saved session) is read. */
export function useTableContext(): number | null {
  return useGuestSessionContext().table;
}

/** This guest's session, or null before hydration (and while a new one is being opened). */
export function useGuestSession(): GuestSession | null {
  return useGuestSessionContext().session;
}

/** How the guest is ordering: mode, table, delivery area, or that they still have to choose. */
export function useVisit(): Visit {
  return useGuestSessionContext().visit;
}

/** Open a new session (another outlet) or change this one's mode or delivery area. */
export function useVisitActions(): VisitActions {
  return useGuestSessionContext().actions;
}
