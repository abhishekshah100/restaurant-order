/*
 * Moving between people on one device (the locked screen). Kept in memory only: a reload starts
 * at the names again.
 */

/** The password asked for from the locked screen: by whom, and why. */
export interface PasswordAsk {
  /** Their email, filled in; nobody's for "Sign in as someone else". */
  identity?: string;
  reason?: 'tooMany' | 'ended';
}

let asked: PasswordAsk | null = null;

/** The sign-in page opens on its form, not on the names. */
export const askForPassword = (ask: PasswordAsk): void => void (asked = ask);
export const passwordAsked = (): PasswordAsk | null => asked;
export const forgetPasswordAsk = (): void => void (asked = null);

let loading = false;

/**
 * Loads a staff page from scratch for another person, so nothing of the last one is left in
 * memory. The first call decides where to (the locked screen knows; the guard only reloads).
 */
export function loadStaffPage(to: string): void {
  if (loading) return;
  loading = true;
  window.location.replace(to);
}

/** Whose pages this tab has shown (staffKey); null after a reload. */
let shown: string | null = null;

export const staffShown = (staff: string): void => void (shown = staff);
/** Whether someone else's pages were shown in this tab before `staff`'s. */
export const wasSomeoneElse = (staff: string): boolean => shown !== null && shown !== staff;
export const wasShown = (staff: string): boolean => shown === staff;
