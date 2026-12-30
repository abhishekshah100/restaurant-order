import type { AdminProfile, AdminSession } from '@/types/admin';
import {
  clearIdleSignOut,
  clearLastActive,
  keepPlace,
  localStore,
  writeLastActive,
} from './idleSignOut';
import { readJSON, removeKey, writeJSON } from './storage';

const SESSION_KEY = 'olive.admin.session.v1';
const BRANCH_KEY = 'olive.admin.branch.v1';
/** The people whose sign-in on this device is locked, latest first (below). */
const LOCKED_KEY = 'olive.admin.locked.v1';
const KEYS: readonly (string | null)[] = [null, SESSION_KEY, BRANCH_KEY, LOCKED_KEY];
/** Where the page's own script finds them, before the app runs (api/earlyReadsScript). */
export const ADMIN_KEYS = { session: SESSION_KEY, branch: BRANCH_KEY } as const;

const isString = (v: unknown): v is string => typeof v === 'string';

/* ---------- Change notifications (this tab and other tabs) ---------- */

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const onStorage = (event: StorageEvent) => {
  if (KEYS.includes(event.key)) notify();
};

/**
 * Calls `listener` whenever the session or the selected branch changes, here or in another
 * tab; returns the unsubscribe function (for useSyncExternalStore).
 */
export function subscribeAdminSession(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('storage', onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', onStorage);
  };
}

/* ---------- Session ---------- */

/** A stored value shaped like the session POST /admin/sessions returns. */
function isAdminSession(value: unknown): value is AdminSession {
  if (typeof value !== 'object' || value === null) return false;
  const { token, admin, expiresAt } = value as Partial<AdminSession>;
  return (
    isString(token) &&
    token !== '' &&
    typeof expiresAt === 'number' &&
    typeof admin === 'object' &&
    admin !== null &&
    isString(admin.name) &&
    isString(admin.email) &&
    isString(admin.phone)
  );
}

/** Keeps the session the server returned on this device. */
export function signInAdmin(session: AdminSession) {
  // Their locked sign-in here is no longer needed; the page they were on still is.
  dropLocked(staffKey(session.admin));
  writeJSON(SESSION_KEY, session);
  // Signing in is using the screen: the idle sign-out counts from now.
  writeLastActive(localStore(), Date.now());
  clearIdleSignOut(localStore());
  notify();
}

/** The stored session while it hasn't expired, else null. */
export function adminSession(now = Date.now()): AdminSession | null {
  const session = readJSON(SESSION_KEY, isAdminSession);
  return session && session.expiresAt > now ? session : null;
}

/**
 * The sign-in was renewed (POST /admin/sessions/current/renew): it lasts until `expiresAt` now.
 * Only ever later, and only for the session still stored. `pinSet`: whether they have a PIN now.
 */
export function extendAdminSession(token: string, expiresAt: number, pinSet?: boolean) {
  const session = readJSON(SESSION_KEY, isAdminSession);
  if (!session || session.token !== token) return;
  if (expiresAt > session.expiresAt) writeJSON(SESSION_KEY, { ...session, expiresAt });
  if (pinSet !== undefined && pinSet !== session.pinSet) setAdminPin(pinSet);
}

/** They set or removed their PIN. */
export function setAdminPin(pinSet: boolean) {
  const session = readJSON(SESSION_KEY, isAdminSession);
  if (!session) return;
  writeJSON(SESSION_KEY, { ...session, pinSet });
  notify();
}

/** Whether the signed-in person has a PIN; undefined when they can't have one (or it's not known). */
export const adminPinSet = (): boolean | undefined => adminSession()?.pinSet;

export const isAdminSignedIn = (now = Date.now()): boolean => adminSession(now) !== null;

/** The bearer token for admin requests while signed in, else null. */
export const adminToken = (): string | null => adminSession()?.token ?? null;

/** The signed-in staff member's id, when their session has it. */
export function adminStaffId(): string | undefined {
  return adminSession()?.admin.id || undefined;
}

/** Tells one member of staff from another: their id (the demo account has none: its email). */
export const staffKey = ({ id, email }: AdminProfile): string => id || email;

/** Who is signed in, as `staffKey` tells people apart. */
export function adminStaffKey(): string | null {
  const session = adminSession();
  return session && staffKey(session.admin);
}

/** The signed-in admin's name, as the server sent it. */
export function adminUsername(): string | undefined {
  return adminSession()?.admin.name.trim() || undefined;
}

/* ---------- Locked sign-ins ---------- */

/**
 * Someone signed in on this device whose screen is locked (backend ADR-130): their session is set
 * aside, out of reach of every staff page, until their PIN opens it. Several people sharing a
 * device are several of these; at most one session is open (SESSION_KEY).
 */
export interface LockedStaff {
  session: AdminSession;
  branch: string | null;
  /** For "Thamel is locked". */
  branchName?: string;
  /** The page they were on, with its query. */
  path: string;
  at: number;
  /** The server hasn't heard of the lock yet (no internet): it's told again (api/staffLock). */
  pending?: boolean;
}

function isLockedStaff(value: unknown): value is LockedStaff {
  if (typeof value !== 'object' || value === null) return false;
  const { session, branch, path, at } = value as Partial<LockedStaff>;
  return (
    isAdminSession(session) &&
    (branch === null || isString(branch)) &&
    isString(path) &&
    path.startsWith('/admin/') &&
    typeof at === 'number'
  );
}
const isLockedList = (value: unknown): value is LockedStaff[] =>
  Array.isArray(value) && value.every(isLockedStaff);

const NOBODY: readonly LockedStaff[] = [];
let lastLocked = NOBODY;

/** The people locked here whose sign-in hasn't ended (the same array until something changes). */
export function lockedStaff(now = Date.now()): readonly LockedStaff[] {
  const people = (readJSON(LOCKED_KEY, isLockedList) ?? []).filter(
    (p) => p.session.expiresAt > now,
  );
  if (JSON.stringify(people) !== JSON.stringify(lastLocked)) lastLocked = people;
  return lastLocked;
}

const writeLocked = (people: readonly LockedStaff[]) =>
  people.length > 0 ? writeJSON(LOCKED_KEY, people) : removeKey(LOCKED_KEY);

const others = (key: string) => lockedStaff().filter((p) => staffKey(p.session.admin) !== key);

/** Locks the open sign-in on this device (the server is told by api/staffLock). */
export function lockAdmin(on: Omit<LockedStaff, 'session' | 'branch'>): LockedStaff | null {
  const session = adminSession();
  if (!session) return null;
  const person = { ...on, session, branch: selectedAdminBranchId() };
  writeLocked([person, ...others(staffKey(session.admin))]);
  removeKey(SESSION_KEY);
  notify();
  return person;
}

/** The server has the lock. */
export function lockArrived(token: string) {
  const people = lockedStaff();
  if (!people.some((p) => p.session.token === token && p.pending)) return;
  writeLocked(people.map((p) => (p.session.token === token ? { ...p, pending: false } : p)));
  notify();
}

/** Their PIN was right: their sign-in and branch are the open ones again. */
export function unlockAdmin(person: LockedStaff, expiresAt: number) {
  writeLocked(others(staffKey(person.session.admin)));
  writeJSON(SESSION_KEY, { ...person.session, expiresAt, pinSet: true });
  if (person.branch) selectAdminBranch(person.branch);
  writeLastActive(localStore(), Date.now());
  clearIdleSignOut(localStore());
  notify();
}

/** Forgets someone locked here (`key`: staffKey), but for the page they were on. */
export function dropLocked(key: string) {
  const person = lockedStaff().find((p) => staffKey(p.session.admin) === key);
  if (!person) return;
  const { branch, path, at } = person;
  if (branch) keepPlace(localStore(), { staff: key, branch, path, at });
  writeLocked(others(key));
  notify();
}

/* ---------- Selected branch ---------- */

/** Remembers the branch the admin works in (and marks it "Last used" in the branch picker). */
export function selectAdminBranch(branchId: string) {
  try {
    window.localStorage.setItem(BRANCH_KEY, branchId);
  } catch {
    // Blocked storage: the choice lasts until the page reloads.
  }
  notify();
}

/** The id of the branch last selected on this device, if any. */
export function selectedAdminBranchId(): string | null {
  try {
    return window.localStorage.getItem(BRANCH_KEY);
  } catch {
    return null;
  }
}

/** The selected branch among these, if it's one of them. */
export function selectedAdminBranch<T extends { id: string }>(
  branches: readonly T[],
): T | undefined {
  const id = selectedAdminBranchId();
  return branches.find((branch) => branch.id === id);
}

export function signOutAdmin() {
  removeKey(SESSION_KEY);
  removeKey(BRANCH_KEY);
  clearLastActive(localStore());
  notify();
}
